import { DISH_VARIANT_IMAGES, RESTAURANT_UNIQUE_IMAGES } from "./image-catalog";

const CUISINE_IMAGE_MAP: Record<string, { src: string; alt: string }> = {
  "South Indian": {
    src: "/images/cuisine-south-indian.jpg",
    alt: "Crispy South Indian dosa and chutneys served fresh",
  },
  Biryani: {
    src: "/images/cuisine-biryani.jpg",
    alt: "Aromatic layered biryani garnished with herbs",
  },
  "North Indian": {
    src: "/images/cuisine-north-indian.jpg",
    alt: "Rich North Indian curry and tandoori bread",
  },
  Chinese: {
    src: "/images/cuisine-chinese.jpg",
    alt: "Wok-tossed Indo-Chinese noodles and starters",
  },
  "Street Food": {
    src: "/images/cuisine-street-food.jpg",
    alt: "Vibrant Indian street food chaat and snacks",
  },
  Healthy: {
    src: "/images/cuisine-healthy.jpg",
    alt: "Fresh, balanced healthy grain and salad bowl",
  },
  Desserts: {
    src: "/images/cuisine-desserts.jpg",
    alt: "Artisanal Indian sweets and desserts",
  },
  Seafood: {
    src: "/images/cuisine-seafood.jpg",
    alt: "Spiced coastal seafood platter",
  },
};

const DISH_IMAGE_RULES: Array<[RegExp, string]> = [
  [
    /mysore masala dosa/i,
    "/images/cuisine-south-indian.jpg",
  ],
  [
    /dosa/i,
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/43/Masala_dosa_01.jpg/960px-Masala_dosa_01.jpg",
  ],
  [
    /vada pav/i,
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/78/Wada_Pav.jpg/960px-Wada_Pav.jpg",
  ],
  [
    /vada/i,
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/06/%E0%B4%89%E0%B4%B4%E0%B5%81%E0%B4%A8%E0%B5%8D%E0%B4%A8%E0%B5%81%E0%B4%B5%E0%B4%9F%E0%B4%95%E0%B5%BE.JPG/960px-%E0%B4%89%E0%B4%B4%E0%B5%81%E0%B4%A8%E0%B5%8D%E0%B4%A8%E0%B5%81%E0%B4%B5%E0%B4%9F%E0%B4%95%E0%B5%BE.JPG",
  ],
  [
    /upma/i,
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a2/Upma_of_Corn.jpg/960px-Upma_of_Corn.jpg",
  ],
  [
    /idli/i,
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a6/Idli_Sambar_Food_by_Ms_Ujwala_Kasambe_DSCN9744_%282%29.jpg/960px-Idli_Sambar_Food_by_Ms_Ujwala_Kasambe_DSCN9744_%282%29.jpg",
  ],
  [
    /mutton biryani/i,
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/b/b9/Mutton_biryani.JPG/960px-Mutton_biryani.JPG",
  ],
  [
    /egg biryani/i,
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/1/1e/Egg_biriyani_kerala_style.jpg/960px-Egg_biriyani_kerala_style.jpg",
  ],
  [
    /paneer biryani/i,
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/68/Panner_Vegetable_Hyderabad_Biryani.jpg/960px-Panner_Vegetable_Hyderabad_Biryani.jpg",
  ],
  [
    /veg dum biryani/i,
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/09/Vegetable_Biryani_IMG_001.jpg/960px-Vegetable_Biryani_IMG_001.jpg",
  ],
  [
    /biryani/i,
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c0/Chicken_Hyderabadi_Biryani.JPG/960px-Chicken_Hyderabadi_Biryani.JPG",
  ],
  [
    /kadai paneer/i,
    "https://upload.wikimedia.org/wikipedia/commons/2/2d/Kadai_Paneer_With_Gravy.jpg",
  ],
  [
    /chilli paneer/i,
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f9/Panir_Tikka_Indian_cheese_grilled.jpg/960px-Panir_Tikka_Indian_cheese_grilled.jpg",
  ],
  [
    /paneer tikka salad/i,
    "/images/cuisine-healthy.jpg",
  ],
  [
    /paneer/i,
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/1/19/Paneer_butter_masala_2.jpg/960px-Paneer_butter_masala_2.jpg",
  ],
  [
    /dal makhani/i,
    "https://upload.wikimedia.org/wikipedia/commons/f/f8/Dal_Makhani.jpg",
  ],
  [
    /chole bhature/i,
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e1/Chole_Bhature_4.jpg/960px-Chole_Bhature_4.jpg",
  ],
  [
    /paratha/i,
    "https://upload.wikimedia.org/wikipedia/commons/f/fc/Aloo_Paratha_North_Indian.jpg",
  ],
  [
    /butter chicken/i,
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/3/3c/Chicken_makhani.jpg/960px-Chicken_makhani.jpg",
  ],
  [
    /chettinad chicken/i,
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c6/ChickenChettinad.JPG/960px-ChickenChettinad.JPG",
  ],
  [
    /grilled chicken bowl/i,
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/1/1f/Chicken_Salad_%287285807632%29.jpg/960px-Chicken_Salad_%287285807632%29.jpg",
  ],
  [
    /kung pao chicken/i,
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/2f/Kung_Pao_Chicken_at_Liqiaoshun_Restaurant_%2820220310175424%29.jpg/960px-Kung_Pao_Chicken_at_Liqiaoshun_Restaurant_%2820220310175424%29.jpg",
  ],
  [
    /rogan josh/i,
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a8/Rogan_josh02.jpg/960px-Rogan_josh02.jpg",
  ],
  [
    /egg fried rice/i,
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/b/b2/Fried_Rice_with_Egg_and_Dalmote.jpg/960px-Fried_Rice_with_Egg_and_Dalmote.jpg",
  ],
  [
    /schezwan fried rice/i,
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d8/Pineapple_fried_rice_at_Banana_Leaf_in_Milpitas%2C_California.jpg/960px-Pineapple_fried_rice_at_Banana_Leaf_in_Milpitas%2C_California.jpg",
  ],
  [
    /jeera rice/i,
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/b/b8/Jeera_Rice_India.jpg/960px-Jeera_Rice_India.jpg",
  ],
  [
    /lemon rice/i,
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/b/bb/Lemon_Rice_in_Kerala.jpg/960px-Lemon_Rice_in_Kerala.jpg",
  ],
  [
    /khichdi/i,
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/1/10/Masala_Khichadi.jpg/960px-Masala_Khichadi.jpg",
  ],
  [
    /hakka noodles/i,
    "/images/cuisine-chinese.jpg",
  ],
  [
    /manchurian/i,
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/3/35/Malai_Kofta_Preparation_India_July_2013.jpg/960px-Malai_Kofta_Preparation_India_July_2013.jpg",
  ],
  [
    /fish fry/i,
    "https://upload.wikimedia.org/wikipedia/commons/f/ff/Indian_Style_Fish_Fry.jpg",
  ],
  [
    /gulab jamun/i,
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/b/b2/KalaJamoon.JPG/960px-KalaJamoon.JPG",
  ],
  [
    /rasmalai/i,
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/6b/Rasmalai_Secretlondon_09.jpg/960px-Rasmalai_Secretlondon_09.jpg",
  ],
  [
    /fruit custard/i,
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/20/Custard_fruit.jpg/960px-Custard_fruit.jpg",
  ],
  [
    /pav bhaji/i,
    "https://upload.wikimedia.org/wikipedia/commons/6/63/Pav_Bhaji.jpg",
  ],
  [
    /pani puri/i,
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/5c/Crispy_Pani_Puri.jpg/960px-Crispy_Pani_Puri.jpg",
  ],
  [
    /dabeli/i,
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/51/Kutchi_dabeli_fillings.JPG/960px-Kutchi_dabeli_fillings.JPG",
  ],
  [
    /bhel puri/i,
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/b/be/BHEL_PURI_HOMEMADE_KOTA_032.jpg/960px-BHEL_PURI_HOMEMADE_KOTA_032.jpg",
  ],
  [
    /kathi roll/i,
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/04/Kati_Roll_Company%2C_Soho%2C_London_%282809874428%29.jpg/960px-Kati_Roll_Company%2C_Soho%2C_London_%282809874428%29.jpg",
  ],
  [
    /sprouts chaat/i,
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/56/Sprouts_Canape.jpg/960px-Sprouts_Canape.jpg",
  ],
  [
    /salad/i,
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/8f/Quinoa_fruit_salad.jpg/960px-Quinoa_fruit_salad.jpg",
  ],
  [
    /chikki/i,
    "https://upload.wikimedia.org/wikipedia/commons/b/b5/Chikki_assortment.jpg",
  ],
  [
    /brownie/i,
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/7a/Chocolate_brownies_without_table.jpg/960px-Chocolate_brownies_without_table.jpg",
  ],
  [
    /thali/i,
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/98/South_Indian_Thali_Cropped.jpg/960px-South_Indian_Thali_Cropped.jpg",
  ],
  [
    /crab/i,
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/69/Crab_Masala_Curry.jpg/960px-Crab_Masala_Curry.jpg",
  ],
  [
    /prawn/i,
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/b/b5/Prawn_curry_with_rice.JPG/960px-Prawn_curry_with_rice.JPG",
  ],
];

const RESTAURANT_IMAGE_POOL: string[] = [
  "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/8b/North_Indian_Vegetarian_Thali-MB51.jpg/960px-North_Indian_Vegetarian_Thali-MB51.jpg",
  "https://thumb.wikimedia.org/wikipedia/commons/thumb/b/b9/Breakfast_South_India.jpg/960px-Breakfast_South_India.jpg",
  "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/27/Tandoori_chicken_Indian.jpg/960px-Tandoori_chicken_Indian.jpg",
  "https://thumb.wikimedia.org/wikipedia/commons/thumb/e/ed/Samosa_4.jpg/960px-Samosa_4.jpg",
  "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a2/Palak_Paneer_curry_on_plate.jpg/960px-Palak_Paneer_curry_on_plate.jpg",
  "https://upload.wikimedia.org/wikipedia/commons/a/ac/Pulao_tiniu.JPG",
  "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/7b/Meen_curry_2.JPG/960px-Meen_curry_2.JPG",
  "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/46/Kheer.jpg/960px-Kheer.jpg",
  "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/4e/Mango_Lassi_.jpg/960px-Mango_Lassi_.jpg",
  "https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e1/Kidney_beans_2.jpg/960px-Kidney_beans_2.jpg",
  "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/6c/Food-Uttapam-1.jpg/960px-Food-Uttapam-1.jpg",
  "https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e3/Therali_Appam-snacks-kollam-kerala-vijayanrajapuram_02.jpg/960px-Therali_Appam-snacks-kollam-kerala-vijayanrajapuram_02.jpg",
  "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d3/Kulfi_2.jpg/960px-Kulfi_2.jpg",
  "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/43/Masala_dosa_01.jpg/960px-Masala_dosa_01.jpg",
  "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c0/Chicken_Hyderabadi_Biryani.JPG/960px-Chicken_Hyderabadi_Biryani.JPG",
  "https://upload.wikimedia.org/wikipedia/commons/f/f8/Dal_Makhani.jpg",
  "https://upload.wikimedia.org/wikipedia/commons/6/63/Pav_Bhaji.jpg",
  "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/69/Crab_Masala_Curry.jpg/960px-Crab_Masala_Curry.jpg",
  "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/6b/Rasmalai_Secretlondon_09.jpg/960px-Rasmalai_Secretlondon_09.jpg",
  "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/8f/Quinoa_fruit_salad.jpg/960px-Quinoa_fruit_salad.jpg",
  "/images/cuisine-chinese.jpg",
  "/images/cuisine-desserts.jpg",
  "/images/cuisine-seafood.jpg",
  "/images/cuisine-street-food.jpg",
];

export function getRestaurantImage(
  restaurantId: string,
  restaurantName: string,
  cuisine: string
): { src: string; fallbackSrc: string; alt: string } {
  const pool =
    RESTAURANT_UNIQUE_IMAGES.length > 0 ? RESTAURANT_UNIQUE_IMAGES : RESTAURANT_IMAGE_POOL;
  const numMatch = restaurantId.match(/\d+/);
  const idx = numMatch
    ? (Math.max(parseInt(numMatch[0], 10) - 1, 0)) % pool.length
    : Math.abs(restaurantName.split("").reduce((a, c) => a + c.charCodeAt(0), 0)) %
      pool.length;
  return {
    src: pool[idx],
    fallbackSrc: getCuisineImage(cuisine).src,
    alt: `${restaurantName} (${cuisine})`,
  };
}

export function getCuisineImage(cuisine: string): { src: string; alt: string } {
  return (
    CUISINE_IMAGE_MAP[cuisine] ?? {
      src: "/images/cuisine-north-indian.jpg",
      alt: `${cuisine} dish`,
    }
  );
}

export function getDishImage(dishName: string, cuisine: string): {
  src: string;
  fallbackSrc: string;
  alt: string;
} {
  const cuisineImg = getCuisineImage(cuisine);
  const exactVariant = DISH_VARIANT_IMAGES[dishName];
  if (exactVariant) {
    return {
      src: exactVariant,
      fallbackSrc: cuisineImg.src,
      alt: `${dishName} — ${cuisineImg.alt}`,
    };
  }
  const matched = DISH_IMAGE_RULES.find(([re]) => re.test(dishName));
  return {
    src: matched ? matched[1] : cuisineImg.src,
    fallbackSrc: cuisineImg.src,
    alt: `${dishName} — ${cuisineImg.alt}`,
  };
}
