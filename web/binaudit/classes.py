"""Waste class IDs, disposal streams and bilingual sorting tips."""

STREAMS = ("wet", "dry", "sanitary", "special")

# The list index is the model class ID. Keep this order when training.
CLASS_NAMES = [
    "plastic_bottle",
    "plastic_film_bag",
    "multilayer_wrapper",
    "paper_cardboard",
    "disposable_cup_plate",
    "metal_can",
    "glass",
    "styrofoam",
    "food_organic",
    "tissue_sanitary",
    "special_care",
    "other_dry",
]

CLASS_TO_STREAM = {
    0: "dry",
    1: "dry",
    2: "dry",
    3: "dry",
    4: "dry",
    5: "dry",
    6: "dry",
    7: "dry",
    8: "wet",
    9: "sanitary",
    10: "special",
    11: "dry",
}

STREAM_TIPS = {
    "wet": {
        "en": "This goes in the wet waste bin.",
        "hi": "Yeh geele kachre ke dibbe mein jayega.",
    },
    "dry": {
        "en": "This goes in the dry waste bin.",
        "hi": "Yeh sookhe kachre ke dibbe mein jayega.",
    },
    "sanitary": {
        "en": "This goes in the sanitary waste bin.",
        "hi": "Yeh sanitary kachre ke dibbe mein jayega.",
    },
    "special": {
        "en": "This goes in the special care waste bin.",
        "hi": "Yeh vishesh dekhbhaal wale kachre ke dibbe mein jayega.",
    },
}
