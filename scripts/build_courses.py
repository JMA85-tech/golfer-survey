"""Builds data/courses.json from scorecard data.

Scorecards (yardage / par / handicap) are factual data collected from public
scorecard listings (GolfPass, 18Birdies) on 2026-12-13. Yardages are from each
course's back (championship) tees. Hole descriptions are ORIGINAL DRAFTS and
must be reviewed by someone who knows the course before launch.
"""
import json, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent

COURSES = [
    {
        "id": "abacoa",
        "name": "Abacoa Golf Club",
        "city": "Jupiter", "county": "Palm Beach", "state": "FL", "access": "public",
        "architect": "Joe Lee (1999)", "tee": "Gold",
        "par":   [4,5,4,3,4,5,4,3,4, 5,4,4,3,4,3,4,5,4],
        "hcp":   [5,15,13,17,11,1,7,9,3, 14,18,2,8,10,16,12,6,4],
        "yards": [445,535,375,214,406,585,411,208,448, 535,320,441,232,404,176,416,548,455],
        "course_note": "Joe Lee's final design, with rolling fairways and elevation changes of up to 30-40 feet.",
        "notes": {
            18: "A demanding tee shot is needed to set up the approach on this strong closing par 4, played toward the Mediterranean-style clubhouse behind the green.",
        },
    },
    {
        "id": "atlantic-national",
        "name": "Atlantic National Golf Club",
        "city": "Lake Worth", "county": "Palm Beach", "state": "FL", "access": "public",
        "architect": "Joe Lee (1988)", "tee": "Blue",
        "par":   [4,4,4,3,5,4,5,3,4, 4,3,4,4,5,3,4,3,5],
        "hcp":   [1,9,11,17,3,13,7,15,5, 14,18,6,8,2,12,4,16,10],
        "yards": [417,365,322,147,513,356,521,183,404, 353,192,364,348,562,180,390,168,522],
        "course_note": "Formerly Grand Lacuna; golfers frequently cite water and bunkering as the main challenges.",
        "notes": {
            1: "Long dogleg left with bunkers guarding the corner. Play short of them or out to the right, which leaves a long shot into a severely sloped green.",
            2: "Water runs all the way down the left side of the fairway. A small, heavily bunkered green sits across the water on the right.",
        },
    },
    {
        "id": "north-palm-beach",
        "name": "North Palm Beach Country Club",
        "city": "North Palm Beach", "county": "Palm Beach", "state": "FL", "access": "public",
        "architect": "Jack Nicklaus (2006 redesign of a 1926 Seth Raynor course)", "tee": "Black",
        "par":   [4,4,5,4,3,4,3,4,4, 4,4,4,5,4,3,4,3,5],
        "hcp":   [6,12,10,2,18,14,16,8,4, 17,13,11,7,3,15,1,5,9],
        "yards": [431,366,606,447,203,430,197,373,430, 362,358,412,511,444,246,494,210,551],
        "course_note": "A Nicklaus Signature municipal course on the Intracoastal, known for elevation, big undulating greens and well-placed fairway bunkers.",
        "notes": {
            5: "The first of three holes along the Intracoastal Waterway, with boats often idling by the tee while the US-1 drawbridge opens.",
            6: "Part of the scenic Intracoastal stretch (holes 5-7).",
            7: "Closes out the Intracoastal stretch with a mid-length par 3.",
        },
    },
    {
        "id": "park-ridge",
        "name": "Park Ridge Golf Course",
        "city": "Lake Worth", "county": "Palm Beach", "state": "FL", "access": "public",
        "architect": "Roy Case (2007)", "tee": "Black",
        "par":   [5,3,4,5,4,4,3,4,3, 5,3,5,4,3,5,3,4,5],
        "hcp":   [1,13,7,5,11,9,15,3,17, 4,12,8,16,18,2,14,10,6],
        "yards": [597,184,419,522,350,375,159,439,237, 544,238,524,310,134,537,166,432,540],
        "course_note": "Built on a former landfill, topping out around 85 feet: rare elevation for South Florida, with six par 3s, six par 4s and six par 5s.",
        "notes": {},
    },
    {
        "id": "the-park",
        "name": "The Park West Palm",
        "city": "West Palm Beach", "county": "Palm Beach", "state": "FL", "access": "public",
        "architect": "Gil Hanse & Jim Wagner (2023)", "tee": "Yellow",
        "par":   [5,4,3,4,3,4,3,4,5, 4,3,4,4,4,5,4,3,5],
        "hcp":   [13,9,17,3,7,11,15,1,5, 10,14,4,8,2,12,18,16,6],
        "yards": [564,416,158,477,260,395,201,453,586, 453,186,474,430,519,510,303,174,586],
        "course_note": "Hanse's sandy, wide-fairway rebuild of the old West Palm Beach muni; GOLF ranked it #36 among the Top 100 Courses You Can Play (2024-25).",
        "notes": {
            4: "A double dogleg through sandy scrub that first bends left around a big inside-corner bunker. The squared-off green sits higher on the right, with a swale and collection area to the left.",
            7: "A reverse Redan: the green runs the opposite way from a classic Redan, with a bunker short of the kicker slope.",
            11: "Plays downhill from an elevated tee to a snaking, heavily contoured green tucked into a corner of the property.",
            12: "A sweeping dogleg left: cut the bunkered corner for a shorter approach into a punchbowl green that funnels toward the middle. Missing right of the green is costly.",
            13: "From a raised tee, the fairway tilts toward the high left side between bunker groups. The domed green sheds balls on most sides; long and right is the worst miss.",
            14: "A brute of a par 4 that plays almost like a par 5, sometimes called a 'par 4.5'.",
            15: "A short, uphill par 5. Two ridge bunkers angling in from the right guard the go-for-it line; laying up leaves a semi-blind third over the hill.",
            16: "A drivable, slightly uphill par 4 where the prevailing southeast wind pushes balls left. A hillside sits short of a long, narrow green set down low.",
            17: "An eight-foot-deep bunker wraps the entire left and front of the green; bailing out short-right leaves lumpy, uneven stances.",
        },
        # Holes 5 (260-yd par 3) and 14 (519-yd par 4) confirmed accurate by site owner, 2026-12-13.
    },
]

# Add the courses imported from GolfCourseAPI / GolfPass (see imported_scorecards.py)
import sys as _sys
_sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from imported_scorecards import IMPORTED, MANUAL, META

for _id, _c in {**IMPORTED, **MANUAL}.items():
    _m = META[_id]
    COURSES.append({
        "id": _id, "name": _c["name"], "city": _c["city"], "county": "Palm Beach", "state": "FL",
        "access": _m["access"], "architect": _m["architect"] or "n/a", "tee": _c["tee"],
        "par": _c["par"], "hcp": _c["hcp"], "yards": _c["yards"],
        "course_note": _m["note"], "notes": {},
        "source": "GolfCourseAPI" if "api_id" in _c else "GolfPass",
    })

def ordinal(n):
    if n in (11, 12, 13):
        return f"{n}th"
    return f"{n}" + {1: "st", 2: "nd", 3: "rd"}.get(n % 10, "th")

def draft(par, yards, hcp):
    """Scorecard-only draft description: states facts, invents no hazards."""
    hard = hcp <= 4
    easy = hcp >= 15
    rank = f"the {ordinal(hcp)}-hardest hole on the card" if hcp > 1 else "the hardest hole on the card"
    if par == 3:
        size = "A long" if yards >= 200 else ("A short" if yards < 150 else "A mid-length")
        tail = "Long irons and hybrids get tested here." if yards >= 200 else "Club selection and the green's contours decide the score."
    elif par == 4:
        size = "A long" if yards >= 430 else ("A short" if yards < 350 else "A mid-length")
        tail = ("Two solid shots are needed to reach in regulation." if yards >= 430
                else "A position-first tee shot sets up a scoring chance." if yards < 350
                else "Driving it in play is the priority.")
    else:
        size = "A long" if yards >= 560 else ("A reachable" if yards < 530 else "A mid-length")
        tail = ("A true three-shotter for most players." if yards >= 560
                else "Long hitters can think about getting home in two." if yards < 530
                else "A good drive opens up options on the second shot.")
    mood = " Rated one of the toughest holes on the course." if hard else (" One of the better birdie chances on the course." if easy else "")
    return f"{size} {yards}-yard par {par}, {rank}.{mood} {tail}".replace("  ", " ")

def build():
    out = []
    for c in COURSES:
        assert len(c["par"]) == len(c["hcp"]) == len(c["yards"]) == 18, c["id"]
        assert sorted(c["hcp"]) == list(range(1, 19)), f"{c['id']}: handicaps not 1-18"
        holes = []
        for i in range(18):
            n = i + 1
            written = c["notes"].get(n)
            holes.append({
                "number": n,
                "par": c["par"][i],
                "yards": c["yards"][i],
                "handicap": c["hcp"][i],
                "description": written or draft(c["par"][i], c["yards"][i], c["hcp"][i]),
                "description_status": "layout-based" if written else "scorecard-draft",
                "needs_check": n in c.get("needs_check", []),
            })
        out.append({
            "id": c["id"], "name": c["name"], "city": c["city"], "county": c["county"],
            "state": c["state"], "access": c["access"], "architect": c["architect"],
            "tee": c["tee"], "course_note": c["course_note"],
            "par": sum(c["par"]), "yards": sum(c["yards"]),
            "front": sum(c["yards"][:9]), "back": sum(c["yards"][9:]),
            "holes": holes,
        })
    return out

if __name__ == "__main__":
    data = build()
    (ROOT / "data").mkdir(exist_ok=True)
    (ROOT / "data" / "courses.json").write_text(json.dumps(
        {"region": "Palm Beach County, FL", "source_note":
         "Scorecards from public listings, Dec 2026; descriptions are drafts pending local review.",
         "courses": data}, indent=2))
    for c in data:
        print(f"{c['name']:32} par {c['par']}  {c['yards']} yds ({c['front']}/{c['back']})")
