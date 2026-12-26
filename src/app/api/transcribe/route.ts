import { NextResponse } from "next/server";
import { generateText } from "ai";
import { getAuthContext } from "@/lib/auth";
import { getGeminiLanguageModel } from "@/lib/genie-agent";

export const maxDuration = 30;

export async function POST(req: Request) {
  const auth = await getAuthContext(req);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const formData = await req.formData();
    const audioFile = formData.get("audio");
    if (!audioFile || !(audioFile instanceof Blob)) {
      return NextResponse.json({ error: "Missing audio file" }, { status: 400 });
    }

    const arrayBuffer = await audioFile.arrayBuffer();
    const data = new Uint8Array(arrayBuffer);
    if (data.byteLength === 0) {
      return NextResponse.json({ error: "Empty audio recording" }, { status: 400 });
    }

    const mediaType = audioFile.type || "audio/webm";

    const runTranscribe = (useFallback: boolean) =>
      generateText({
        model: getGeminiLanguageModel(useFallback),
        messages: [
          {
            role: "user",
            content: [
              {
                type: "text",
                text: "Transcribe ONLY clear, intentional human speech directed at the microphone. The speaker may speak English, Hindi, or Hinglish. Ignore all background noise, horns, traffic, static, coughs, or filler sounds (like 'hmm', 'ehem', 'uh'). NEVER output tags such as <noise>, [noise], [silence], or [music]. If there is no clear spoken words, return an empty string. Output ONLY the clean spoken words.",
              },
              {
                type: "file",
                data,
                mediaType,
              },
            ],
          },
        ],
      });

    let result;
    try {
      result = await runTranscribe(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("429") || msg.toLowerCase().includes("quota")) {
        result = await runTranscribe(true);
      } else {
        throw err;
      }
    }

    const cleaned = result.text
      .replace(/<[^>]+>|\[[^\]]+\]/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    if (/^(ehem|hmm+|uh+|um+|ah+|hh+|shh+|noise|silence|[.,!?\s])*$/i.test(cleaned)) {
      return NextResponse.json({ text: "" });
    }

    return NextResponse.json({ text: cleaned });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Transcription failed" },
      { status: 500 }
    );
  }
}
