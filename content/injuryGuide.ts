/**
 * Jobsite injury response guide (DRAFT).
 *
 * This is the file to edit. Wording for the 14 scenarios and the emergency-info
 * labels is ported from the draft guide. Notify & Report wording is ported from
 * the draft PDF (it was not in the scenario source file).
 *
 * Keep [TBC*] on any line that still needs a physician's sign-off, and keep a
 * matching note in `flags`. Do not remove the draft banner until the Mull Iron
 * safety manager and a licensed physician approve the guide.
 */
import type {
  EmergencyField,
  Hotline,
  NotifyPage,
  ReviewerPage,
  Scenario,
  WebLink,
} from './types';

export const TBC_LABEL = "TO BE CONFIRMED BY REVIEWING PHYSICIAN";

export const DRAFT_BANNER =
  "DRAFT — pending safety manager and physician review";

export const DISCLAIMER =
  "DRAFT — not for site use until reviewed and approved by the Mull Iron safety manager and a licensed physician. Not a substitute for professional medical care.";

export const GUIDE_META = {
  kicker: "Jobsite Injury Response Guide",
  audience: "Steel erection | Ironworkers Local 17 | Cleveland, OH",
  prompt: "WHAT HAPPENED? TAP ONE",
  lifeThreatening: "LIFE THREATENING? CALL 911 FIRST",
  revision: "Rev. date not set",
} as const;

export const SCENARIOS: Scenario[] = [
  {
    "id": "cpr",
    "color": "#B00020",
    "group": "Life-threatening",
    "tile": "NOT BREATHING / UNRESPONSIVE",
    "sub": "CPR & AED",
    "title": "NOT BREATHING / UNRESPONSIVE: CPR & AED",
    "call": "<b>ALWAYS.</b> Person does not respond and is not breathing, or is only gasping. Call first, then start CPR.",
    "steps": [
      "<b>Scene safe?</b> Tap shoulders and shout. Look at the chest for normal breathing (no more than 10 seconds).",
      "Not responding, not breathing normally? <b>Shout for help. CALL 911</b> on speaker. Send someone for the <b>AED</b> and first aid kit.",
      "Lay the person flat on their back on a firm surface. Heel of one hand on the center of the chest, other hand on top. <b>Push hard and fast:</b> at least 2 inches (5 cm), 100 to 120 per minute. Let the chest come all the way up.",
      "Trained? After every 30 pushes give 2 breaths (1 second each, chest rises). Not trained or unsure? <b>Keep pushing without stopping.</b>",
      "<b>AED arrives:</b> turn it on and follow the voice prompts. Bare chest, pads on as pictured. Nobody touches the person while it checks or shocks.",
      "After the shock (or \"no shock\") <b>start pushing again right away.</b> Switch pushers about every 2 minutes.",
      "Suspected opioid overdose and naloxone is on site: <b>give naloxone</b>, keep doing CPR. [TBC*]"
    ],
    "donts": [
      "Don't stop CPR until EMS takes over, the person moves or breathes normally, or the AED tells you to stop.",
      "Don't lean on the chest between pushes.",
      "Don't waste time checking for a pulse over and over.",
      "Don't touch the person during AED analysis or shock."
    ],
    "flags": [
      "Whether naloxone is stocked and who may give it (company policy and counsel).",
      "CPR wording must match the course the crew actually took."
    ],
    "after": "Tell the supervisor, safety manager and Local 17 steward at once. A death must be reported to OSHA within 8 hours. Keep the AED with the person for EMS.",
    "seeAlso": []
  },
  {
    "id": "fall",
    "color": "#B00020",
    "group": "Life-threatening",
    "tile": "FALL FROM HEIGHT",
    "sub": "Fall to a lower level",
    "title": "FALL FROM HEIGHT (to a lower level)",
    "call": "<b>Any fall from height with an injury</b>, neck or back pain, confusion, passing out, or if you are not sure. When in doubt, call.",
    "steps": [
      "<b>Make the scene safe.</b> Stop work above and around. Watch for falling tools, steel or loads. Keep others back.",
      "<b>CALL 911.</b> Give the address and the exact spot (see EMERGENCY INFO). Send someone to meet the ambulance at the gate.",
      "<b>Stay with the person.</b> Tell them to lie still. Leave them in the position found, especially if neck, back, hip or pelvis may be hurt, unless the area is unsafe. [TBC*]",
      "Check breathing. Not breathing normally or not responding? <b>Go to CPR & AED.</b>",
      "Heavy bleeding? <b>Press firmly</b> on the wound with a clean cloth (see BLEEDING page).",
      "Protect them from cold and heat: cover with a coat or blanket, or shade them. Reassure and keep talking.",
      "Note the time, height and what they say. Tell 911 about confusion, vomiting or seizure."
    ],
    "donts": [
      "Don't move them unless the area is unsafe (fire, unstable steel, falling load).",
      "Don't sit them up or let them stand or walk it off.",
      "Don't give food or drink.",
      "Don't leave them alone."
    ],
    "flags": [
      "How to move a person with a suspected spine injury when the area is unsafe. The 2024 guidance on spinal motion changed; exact wording needs physician sign-off."
    ],
    "after": "Tell the supervisor, safety manager and Local 17 steward. Hospital admission: OSHA within 24 hours. Death: within 8 hours. Leave harness, lanyard and anchor as found.",
    "seeAlso": [
      "cpr",
      "bleeding"
    ]
  },
  {
    "id": "harness",
    "color": "#B00020",
    "group": "Life-threatening",
    "tile": "HANGING IN HARNESS",
    "sub": "Suspension trauma / rescue",
    "title": "HANGING IN HARNESS (suspended after a fall arrest)",
    "call": "<b>ALWAYS</b> for a suspended worker, even if awake and talking. Call 911 <b>and</b> start the site rescue plan at the same time. Do not wait for EMS if your trained team can safely rescue.",
    "steps": [
      "<b>Start the site fall rescue plan NOW.</b> Rescue as fast as possible: OSHA says hanging can cause unconsciousness and death in under 30 minutes.",
      "One person <b>calls 911</b> on speaker and meets the ambulance.",
      "<b>Only trained rescuers</b> with the site rescue equipment do the rescue, using their own fall protection. Site rescue method and team: see the box below (fill in).",
      "Waiting: keep talking to them. If they can, tell them to <b>pump their legs</b> or push on a foothold to keep blood moving.",
      "Watch for warning signs: faint, dizzy, sick to the stomach, sweaty, pale, short of breath, vision going gray. <b>Unconscious means rescue even faster.</b>",
      "Once down: check breathing and treat as an injured person. Keep the airway open. Not breathing normally? <b>Go to CPR & AED.</b>",
      "<b>Every rescued worker goes to a hospital check</b> even if they feel fine. Body position after rescue: follow the site rescue plan. [TBC*]"
    ],
    "donts": [
      "Don't leave a worker hanging just to wait for the ambulance if trained rescuers can reach them.",
      "Don't send untrained people or anyone without fall protection.",
      "Don't let a rescued worker walk off or go back to work before a medical check.",
      "Don't rush the person onto their feet; handle gently."
    ],
    "flags": [
      "Body position after rescue (flat or semi-seated) and handling to avoid new injury.",
      "Site rescue method, equipment and named rescuers must be filled in and match the written fall rescue plan."
    ],
    "after": "Tell the supervisor, safety manager and Local 17 steward. Hospital admission: OSHA within 24 hours. Keep harness, lanyard and anchor as found for the review.",
    "seeAlso": [
      "cpr"
    ],
    "field": {
      "key": "rescue",
      "label": "Site rescue method, equipment and rescuers (fill in)"
    }
  },
  {
    "id": "bleeding",
    "color": "#B00020",
    "group": "Life-threatening",
    "tile": "SEVERE BLEEDING / CUT / AMPUTATION",
    "sub": "Press, tourniquet, save the part",
    "title": "SEVERE BLEEDING / CUT / AMPUTATION",
    "call": "<b>Blood spurting or soaking through, bleeding that will not stop, ANY amputation (fingertip too)</b>, deep wounds, or pale, sweaty, faint person.",
    "steps": [
      "<b>CALL 911</b> on speaker. Put on gloves if available.",
      "<b>Press hard</b> on the wound with a thick clean cloth or gauze, both hands, and keep pressing. Hemostatic gauze, if in the kit, helps.",
      "Blood soaks through? <b>Add more on top.</b> Do not remove the first layer. When it stops, wrap a pressure bandage.",
      "<b>Arm or leg bleeding that is life-threatening or will not stop:</b> put a tourniquet above the wound and tighten until the bleeding stops. Write the time on it.",
      "Lay the person down, keep them warm, and keep watching them and the bleeding.",
      "<b>Amputated part:</b> wrap in clean dry gauze, seal in a plastic bag, put the bag on ice (or in a cold pack). It goes with the person. [TBC*]",
      "Not breathing normally or not responding? <b>Go to CPR & AED.</b>"
    ],
    "donts": [
      "Don't wait to see if it stops on its own.",
      "Don't peel off soaked dressings; add more.",
      "Don't loosen or remove a tourniquet. EMS does that.",
      "Don't put the severed part directly on ice or in water.",
      "Don't touch blood without gloves if you can help it."
    ],
    "flags": [
      "Severed-part care (dry versus moist gauze, bag on ice). Public first-aid guidance is limited; reviewer to confirm the wording.",
      "Tourniquet brand and training must match what is in the kits."
    ],
    "after": "Tell the supervisor, safety manager and Local 17 steward. Amputation (even a fingertip) or hospital admission: OSHA within 24 hours.",
    "seeAlso": [
      "cpr"
    ]
  },
  {
    "id": "crush",
    "color": "#B00020",
    "group": "Life-threatening",
    "tile": "CRUSHED OR PINNED / STRUCK BY STEEL OR LOAD",
    "sub": "Stop the lift, call, protect",
    "title": "CRUSHED, PINNED OR STRUCK BY STEEL / LOAD",
    "call": "<b>ALWAYS</b> for a person crushed, pinned, or hit hard by steel or a load. Do not wait to see how they look.",
    "steps": [
      "<b>STOP THE LIFT.</b> Signal the operator to stop and hold. Secure the load. Keep everyone out from under it.",
      "<b>CALL 911.</b> Say \"worker crushed or pinned\" and the exact spot (see EMERGENCY INFO). Send someone to meet EMS.",
      "<b>Stay with them.</b> Keep them calm and still. Check breathing. Not breathing normally? <b>Go to CPR & AED.</b>",
      "<b>Heavy bleeding:</b> press firmly with a clean cloth. Life-threatening arm or leg bleeding: tourniquet, tight until it stops (see BLEEDING).",
      "Neck, back, hip or pelvis may be hurt? <b>Leave them as found</b> unless the area is unsafe.",
      "Keep them warm. Do not give food or drink.",
      "<b>Pinned person:</b> ask the 911 dispatcher before the load is lifted or released. Follow EMS directions. [TBC*]"
    ],
    "donts": [
      "Don't move them unless the area is unsafe.",
      "Don't let anyone rig or lift the load unless the competent person on site directs it.",
      "Don't stand or work under a suspended or shifting load.",
      "Don't remove a tourniquet."
    ],
    "flags": [
      "When it is safe or required to release a pinned person before EMS arrives. No public first-aid guidance covers this; reviewer or EMS medical director must write it.",
      "Whether a long-pinned limb needs special handling on release (not covered here)."
    ],
    "after": "Tell the supervisor, safety manager, rigging/crane competent person and Local 17 steward. Amputation or hospital admission: OSHA within 24 hours. Leave rigging and load as found once the person is safe.",
    "seeAlso": [
      "cpr",
      "bleeding"
    ]
  },
  {
    "id": "head",
    "color": "#B34700",
    "group": "Serious injury",
    "tile": "HEAD, NECK OR BACK INJURY",
    "sub": "Blow to head, spine injury",
    "title": "HEAD, NECK OR BACK INJURY",
    "call": "<b>Passing out (even briefly), worsening headache, vomiting, confusion, seizure, vision changes, scalp swelling or dent, neck or back pain, or can't move or feel arms or legs.</b>",
    "steps": [
      "<b>Stop work. Make the area safe.</b> Any warning sign above? <b>CALL 911.</b>",
      "<b>Stay with the person.</b> Tell them to stay still. Neck, back, hip or pelvis may be hurt? Leave them as found unless the area is unsafe. [TBC*]",
      "Check breathing. Not breathing normally or not responding? <b>Go to CPR & AED.</b>",
      "Bleeding: press with a clean cloth (see BLEEDING page).",
      "Seizure: clear the area, protect their head, stay with them, call 911.",
      "<b>Even a bump with no warning signs:</b> take the worker off the job until a health care professional checks them. Someone else drives.",
      "Keep them warm and quiet. Watch for changes until care arrives."
    ],
    "donts": [
      "Don't move the neck or back, or sit them up.",
      "Don't let them go back to work, climb or drive the same day.",
      "Don't leave them alone.",
      "Don't give food or drink."
    ],
    "flags": [
      "Handling a suspected spine injury if the person must be moved.",
      "Scalp wound with a possible skull dent: how hard to press.",
      "Who drives a worker to the clinic when 911 is not needed."
    ],
    "after": "Tell the supervisor, safety manager and Local 17 steward. Loss of consciousness is always recordable. Hospital admission: OSHA within 24 hours.",
    "seeAlso": [
      "cpr",
      "bleeding"
    ]
  },
  {
    "id": "bone",
    "color": "#B34700",
    "group": "Serious injury",
    "tile": "BROKEN BONE",
    "sub": "Fracture, sprain, strain",
    "title": "BROKEN BONE / SPRAIN / STRAIN",
    "call": "<b>Bone sticking out, heavy bleeding, hand or foot below the injury is blue, purple or pale</b>, or head, neck, back, hip or pelvis may be hurt.",
    "steps": [
      "<b>Stop the work.</b> Keep the person still and as comfortable as you can.",
      "Heavy bleeding or open fracture: <b>press firmly</b> (see BLEEDING page). Cover open wounds with a clean dressing.",
      "Leave a bent or deformed limb <b>in the position found</b>.",
      "Splint to cut pain and prevent more injury if you are trained, or if they must be moved. Pad it and hold the joints above and below.",
      "Cold pack in a cloth on the area, 20 to 30 minutes. [TBC*]",
      "Watch for shock: pale, sweaty, faint. Lay them down, keep warm, <b>call 911</b>.",
      "Not 911? <b>Take them to the ER or clinic.</b> Someone else drives. Every suspected break needs an X-ray."
    ],
    "donts": [
      "Don't straighten the limb or push bone back in.",
      "Don't test it by making them move it.",
      "Don't put ice straight on skin.",
      "Don't let them go back to work or drive themselves."
    ],
    "flags": [
      "Cold pack timing (from research notes; reviewer to confirm).",
      "Splinting method for crew training level."
    ],
    "after": "Tell the supervisor, safety manager and Local 17 steward. A fracture a clinician diagnoses is recordable. Safety manager starts the BWC claim.",
    "seeAlso": [
      "bleeding"
    ]
  },
  {
    "id": "burn",
    "color": "#B34700",
    "group": "Serious injury",
    "tile": "BURN",
    "sub": "Welding, torch, hot metal",
    "title": "BURN (welding, cutting, hot steel)",
    "call": "<b>Large or deep burn, burn on face, hands, feet or groin, burn all the way around a limb, trouble breathing, electrical or chemical burn.</b> [TBC*]",
    "steps": [
      "<b>Get away from the heat, sparks or slag.</b> Clothes on fire? Stop, drop and roll, or smother with a blanket.",
      "<b>Cool the burn right away</b> with clean running water, 5 to 20 minutes.",
      "No running water? Cool a burn with unbroken skin using <b>ice wrapped in cloth.</b>",
      "<b>Take off rings, watches, belts and tight items</b> near the burn before it swells.",
      "After cooling, cover loosely with a <b>clean, dry, non-stick dressing</b> or clean cloth.",
      "Large burn: keep the rest of the body warm while cooling. Watch for shivering.",
      "Not breathing normally or not responding? <b>Go to CPR & AED.</b>"
    ],
    "donts": [
      "Don't put ice directly on skin.",
      "Don't use butter, oil or toothpaste.",
      "Don't pop blisters.",
      "Don't pull off clothing or slag stuck to the burn; cut around it."
    ],
    "flags": [
      "Exactly which burns need 911 or a burn center (research lists MetroHealth as an Ohio burn center)."
    ],
    "after": "Tell the supervisor, safety manager and Local 17 steward. A burn needing more than first aid is recordable. Hospital admission: OSHA within 24 hours.",
    "seeAlso": [
      "cpr"
    ]
  },
  {
    "id": "eye",
    "color": "#B34700",
    "group": "Serious injury",
    "tile": "EYE INJURY",
    "sub": "Particle, chemical, arc flash",
    "title": "EYE INJURY (particle, chemical, arc flash)",
    "call": "<b>Object stuck in the eye, blood in the eye, vision loss, high-speed injury (grinding, chipping, nail), or serious chemical splash.</b> Go to the ER.",
    "steps": [
      "<b>CHEMICAL:</b> go to the <b>eyewash NOW</b>. Flush at least <b>15 minutes</b>. Hold the lids open. Keep the hurt eye lower so it does not wash into the good eye.",
      "Take out contact lenses if they come out easily. Send for the <b>SDS</b>. Call Poison Control <b>1-800-222-1222</b>.",
      "<b>SPECK OR DUST:</b> don't rub. Let tears wash it out, or flush with clean tap water or eyewash.",
      "<b>HIGH-SPEED OR STUCK OBJECT:</b> don't touch or flush. Tape a paper cup or hard shield over the eye so nobody touches it. <b>Get medical care now.</b>",
      "<b>ARC FLASH</b> (gritty, painful, tearing after seeing an arc): see a medical professional. [TBC*]",
      "Still feels like something is in the eye? Get medical care."
    ],
    "donts": [
      "Don't rub the eye.",
      "Don't pull out an object stuck in the eye.",
      "Don't press on the eye.",
      "Don't send the worker back to work after a high-speed or penetrating injury."
    ],
    "flags": [
      "Arc flash first aid and when to send to the ER.",
      "Site eyewash locations and the chemical SDS location must be filled in (EMERGENCY INFO)."
    ],
    "after": "Tell the supervisor, safety manager and Local 17 steward. Loss of an eye: OSHA within 24 hours. Know where the eyewash is (EMERGENCY INFO).",
    "seeAlso": []
  },
  {
    "id": "electric",
    "color": "#B34700",
    "group": "Serious injury",
    "tile": "ELECTRICAL SHOCK",
    "sub": "Shock, arc, power line",
    "title": "ELECTRICAL SHOCK",
    "call": "<b>Burns, pain, confusion, passing out or trouble breathing</b>, or <b>any contact with a power line</b>. When in doubt, call.",
    "steps": [
      "<b>DON'T TOUCH THE PERSON</b> until the power is off or they are clear. Have the electrician or competent person shut off the power.",
      "<b>Power line or equipment touching a line:</b> keep everyone far back. Call 911 and the utility. [TBC*]",
      "<b>CALL 911.</b> Tell them it was an electrical shock.",
      "Once safe: check breathing. Not breathing normally or not responding? <b>Go to CPR & AED.</b>",
      "Shock victims often fall too. Neck or back may be hurt? <b>Leave them as found.</b>",
      "Cool burns with running water and cover loosely (see BURN). Look for entry and exit burns.",
      "Stay with them. <b>Anyone shocked gets checked by a medical professional</b>, even if they feel fine."
    ],
    "donts": [
      "Don't touch them while still in contact with power.",
      "Don't pull them free with hands, or with wet or metal objects.",
      "Don't go near downed lines or anything touching them.",
      "Don't let them go back to work before a medical check."
    ],
    "flags": [
      "Distance to keep from power lines and operator instructions for equipment on a line.",
      "Who can de-energize on this site and how to reach them (fill in)."
    ],
    "after": "Tell the supervisor, safety manager and Local 17 steward. Loss of consciousness is recordable. Keep the equipment or circuit locked out until a competent person checks it.",
    "seeAlso": [
      "cpr",
      "burn"
    ]
  },
  {
    "id": "heat",
    "color": "#0D47A1",
    "group": "Medical and weather",
    "tile": "HEAT ILLNESS",
    "sub": "Heat exhaustion, heatstroke",
    "title": "HEAT ILLNESS (heat exhaustion / heatstroke)",
    "call": "<b>Confused, acting strange, slurred speech, seizure or passes out.</b> That is heatstroke: call 911 and cool right away.",
    "steps": [
      "<b>Stop work. Move to shade or a cool area.</b>",
      "Take off extra clothing and gear. Limit any effort.",
      "Awake and able to swallow? Give <b>cool drinks</b>.",
      "<b>HEATSTROKE (confused or passed out):</b> CALL 911. Cool the whole body right away: cold-water tub up to the neck, up to <b>15 minutes</b>.",
      "No tub? Use ice packs, wet towels or sheets, hose or cold shower, cooling vest and <b>fanning</b>.",
      "<b>Keep cooling until EMS takes over.</b> Stay with them. Not breathing normally? <b>Go to CPR & AED.</b>",
      "<b>Mild</b> (cramps, heavy sweat, tired, headache): rest in shade, sip cool water, watch closely. Worse or not better? Call 911."
    ],
    "donts": [
      "Don't leave them alone.",
      "Don't give drinks to someone who is confused or can't swallow safely.",
      "Don't send them back to work to walk it off.",
      "Don't wait to cool a person with heatstroke."
    ],
    "flags": [
      "Where the cooling tub, ice and shade are on this site (fill in EMERGENCY INFO).",
      "Rest time and return-to-work rules after mild heat illness."
    ],
    "after": "Tell the supervisor, safety manager and Local 17 steward. Hospital admission: OSHA within 24 hours. Drinking fluids alone is first aid only.",
    "seeAlso": [
      "cpr"
    ]
  },
  {
    "id": "cold",
    "color": "#0D47A1",
    "group": "Medical and weather",
    "tile": "COLD STRESS",
    "sub": "Hypothermia, frostbite",
    "title": "COLD STRESS (hypothermia / frostbite)",
    "call": "<b>Drowsy, confused, mumbling, can't stay awake, can't help with their clothes, or skin pale, blue or frozen.</b>",
    "steps": [
      "<b>Move to a warm place</b> (heated shelter), out of wind and wet.",
      "<b>Take off wet clothing.</b> Wrap in dry blankets or clothes. Cover head and neck.",
      "Can't get inside? Insulate from the ground, cover head and neck, shield from wind with plastic or foil plus a dry layer.",
      "Alert and able to swallow? Give <b>warm, high-calorie food or drink</b>.",
      "Rewarm with heat packs or warm blankets, following the maker's directions. Put a layer between the heat and the skin and check for burns.",
      "<b>FROSTBITE</b> (hard, white or gray, numb skin): warm in clean lukewarm water, 99 to 104 F (37 to 40 C). No water? Warm room air or their own warm skin. Get medical care.",
      "Drowsy or confused: <b>call 911</b>, keep rewarming, handle gently."
    ],
    "donts": [
      "Don't rub or massage skin or limbs.",
      "Don't use direct heat on arms and legs.",
      "Don't use a hot shower or hot bath on a drowsy or confused person.",
      "Don't break frostbite blisters."
    ],
    "flags": [
      "Where the warm-up shelter is on this site (fill in EMERGENCY INFO).",
      "Gentle handling wording."
    ],
    "after": "Tell the supervisor, safety manager and Local 17 steward. Treatment beyond first aid makes it recordable. The Local 17 agreement calls for a heated shelter in cold weather.",
    "seeAlso": []
  },
  {
    "id": "medical",
    "color": "#0D47A1",
    "group": "Medical and weather",
    "tile": "CHEST PAIN / STROKE / MEDICAL EMERGENCY",
    "sub": "Heart, stroke, choking, seizure",
    "title": "CHEST PAIN / STROKE / MEDICAL EMERGENCY",
    "call": "<b>ALWAYS:</b> chest pain or pressure, stroke signs, can't breathe or speak (choking), passing out, seizure, suspected overdose.",
    "steps": [
      "<b>CALL 911 FIRST</b> on speaker. Send someone for the AED. Stay with the person.",
      "<b>CHEST PAIN:</b> sit and rest. Alert adult, no aspirin allergy, not told to avoid it? May chew and swallow aspirin (162 to 325 mg). Unsure? Skip it. [TBC*]",
      "<b>STROKE (FAST):</b> Face drooping, Arm weak, Speech slurred, Time to call 911. Note when it started.",
      "<b>CHOKING</b> (can't cough, speak or breathe): <b>5 back blows, then 5 belly thrusts</b>, repeat. Passes out? Lower to the ground, call 911, start CPR.",
      "<b>OVERDOSE</b> (suspected opioid, not responding, not breathing normally): call 911, <b>CPR</b>, give naloxone if on site. [TBC*]",
      "<b>SEIZURE:</b> help them to the ground, clear the area, turn on their side, stay. Call 911 if first seizure, over 5 minutes, hurt, or slow to wake.",
      "Not breathing normally or not responding? <b>Go to CPR & AED.</b>"
    ],
    "donts": [
      "Don't let them walk it off or drive themselves.",
      "Don't give aspirin if allergic or unsure.",
      "Don't give anything by mouth if confused or can't swallow safely.",
      "Don't leave them alone."
    ],
    "flags": [
      "Whether aspirin and naloxone are stocked and who may give them (company policy and counsel).",
      "Wording for other emergencies (low blood sugar, severe allergic reaction) if the company wants them added."
    ],
    "after": "Tell the supervisor, safety manager and Local 17 steward. A death must be reported to OSHA within 8 hours; hospital admission within 24 hours. Safety manager decides if it is work-related.",
    "seeAlso": [
      "cpr"
    ]
  },
  {
    "id": "minor",
    "color": "#1B5E20",
    "group": "Minor",
    "tile": "MINOR INJURY",
    "sub": "Small cut, scrape, bruise",
    "title": "MINOR INJURY (small cut, scrape, bruise, sore muscle)",
    "call": "<b>Bleeding that won't stop with firm pressure, a deep or gaping cut, a hard blow to the head, numbness, or anything that looks worse than it should.</b> Use the matching page.",
    "steps": [
      "<b>Stop work</b> and let the first-aider look at it.",
      "Put on gloves. <b>Press with a clean cloth</b> until bleeding stops.",
      "<b>Rinse</b> the wound with running tap water.",
      "<b>Cover</b> with a clean dressing or bandage.",
      "Bruise or strain: cold pack in a cloth for 20 to 30 minutes. [TBC*]",
      "Watch it. <b>Redness, swelling, pus, more pain or fever:</b> get medical care.",
      "<b>Report it the same shift,</b> even if it is small."
    ],
    "donts": [
      "Don't pour peroxide or iodine into the wound.",
      "Don't tough it out. Report every injury.",
      "Don't touch blood without gloves.",
      "Don't ignore a hand, eye or head injury."
    ],
    "flags": [
      "Cold pack timing (from research notes; reviewer to confirm)."
    ],
    "after": "Tell the supervisor and safety manager the same shift, and the Local 17 steward. If it needs more than first aid (for example stitches), it may be recordable and need a BWC claim.",
    "seeAlso": [
      "bleeding"
    ]
  }
];

export const EMERGENCY_FIELDS: EmergencyField[] = [
  {
    "key": "siteAddress",
    "label": "SITE ADDRESS"
  },
  {
    "key": "gateGps",
    "label": "AMBULANCE GATE / GPS (lat, long)"
  },
  {
    "key": "hospital",
    "label": "NEAREST HOSPITAL / ER (name, address, phone)"
  },
  {
    "key": "trauma",
    "label": "NEAREST TRAUMA CENTER (name, address)"
  },
  {
    "key": "aed",
    "label": "AED LOCATION"
  },
  {
    "key": "kit",
    "label": "FIRST AID KIT LOCATION"
  },
  {
    "key": "eyewash",
    "label": "EYEWASH LOCATION"
  },
  {
    "key": "coolingShelter",
    "label": "COOLING AREA / WARM-UP SHELTER"
  },
  {
    "key": "firstAiders",
    "label": "SITE FIRST-AIDER(S) (name, phone)"
  },
  {
    "key": "foreman",
    "label": "FOREMAN (name, phone)"
  },
  {
    "key": "safetyMgr",
    "label": "SAFETY MANAGER (name, phone)"
  },
  {
    "key": "gcContact",
    "label": "GC CONTACT (name, phone)"
  },
  {
    "key": "steward",
    "label": "UNION STEWARD, LOCAL 17 (name, phone)"
  },
  {
    "key": "companyOffice",
    "label": "COMPANY OFFICE (phone)"
  },
  {
    "key": "rescue",
    "label": "SITE RESCUE METHOD, EQUIPMENT AND RESCUERS (FILL IN)"
  }
];

export const NOTIFY: NotifyPage = {
  "title": "NOTIFY & REPORT",
  "sections": [
    {
      "heading": "1. NOTIFY NOW",
      "bullets": [
        "911 if life-threatening. Call first.",
        "Your supervisor / superintendent right away.",
        "Company safety manager right away. They make the OSHA and BWC calls.",
        "Local 17 steward (CBA Article VI). The steward sees that an injured ironworker gets first aid and, if seriously hurt, goes to the hospital.",
        "GC contact per the site plan."
      ]
    },
    {
      "heading": "2. OSHA REPORTING (employer)",
      "bullets": [
        "Death: report within 8 hours.",
        "Inpatient hospitalization, amputation (fingertip too), or loss of an eye: report within 24 hours.",
        "Call 1-800-321-OSHA (6742) or report at osha.gov. Area office: (216) 447-4194.",
        "Don't wait. Tell the safety manager immediately so the clock is not missed."
      ]
    },
    {
      "heading": "3. OHIO BWC",
      "bullets": [
        "First Report of Injury to Ohio BWC, online at bwc.ohio.gov or through the company's managed care organization. The safety manager or employer files it.",
        "Injury with 7 or more days of lost time: written report to BWC within a week (ORC 4123.28).",
        "Give the injured worker a copy of what is filed.",
        "Company confirms its BWC process (state fund or self-insured) [TBC*]."
      ]
    },
    {
      "heading": "4. AT THE SCENE",
      "bullets": [
        "Preserve the scene. Once the person is safe, don't move steel, rigging, equipment or fall gear unless needed to prevent more harm. Take photos if safe.",
        "Drug and alcohol test after the incident per company policy / CISAP. Timing and who is tested: [TBC*] (policy not confirmed).",
        "Write down what happened, where, when, and who you told and when."
      ]
    }
  ],
  "witnesses": [
    {
      "key": "witness1",
      "label": "Witness 1 (name, phone)"
    },
    {
      "key": "witness2",
      "label": "Witness 2 (name, phone)"
    },
    {
      "key": "witness3",
      "label": "Witness 3 (name, phone)"
    },
    {
      "key": "injuryTime",
      "label": "Date and time of injury"
    }
  ],
  "flags": [
    "Company confirms its BWC process (state fund or self-insured).",
    "Post-accident drug and alcohol test timing and who is tested (CISAP policy not confirmed)."
  ]
};

export const HOTLINES: Hotline[] = [
  {
    "label": "Emergency",
    "display": "911",
    "dial": "911"
  },
  {
    "label": "OSHA 24-hour line",
    "display": "1-800-321-OSHA (6742)",
    "dial": "18003216742"
  },
  {
    "label": "OSHA Cleveland area office",
    "display": "(216) 447-4194",
    "dial": "2164474194"
  },
  {
    "label": "Poison Control",
    "display": "1-800-222-1222",
    "dial": "18002221222"
  }
];

export const GUIDE_LINKS: WebLink[] = [
  {
    "label": "osha.gov",
    "url": "https://www.osha.gov"
  },
  {
    "label": "bwc.ohio.gov",
    "url": "https://www.bwc.ohio.gov"
  }
];

export const REVIEWER: ReviewerPage = {
  "title": "FOR REVIEWERS",
  "intro": "Remove this page before site use.",
  "paragraphs": [
    "Basis of the steps: 2024 AHA and Red Cross Guidelines for First Aid; 2025 AHA Guidelines for CPR and ECC (CPR, AED, choking, naloxone); OSHA SHIB 03-24-2004 (suspension trauma). Legal and union points come from the research page (OSHA 1904.39, 1926.50, ORC 4123.28, Local 17 agreement 2023-2028 Articles IV and VI).",
    "Before site use: physician review of every scenario page; safety manager review; counsel and insurer or TPA review of the disclaimer and notification chain; fill in EMERGENCY INFO per site; match the site rescue plan, emergency plan and GC plan; replace [company] and Rev. date in the footer.",
    "Not found publicly: full CISAP post-accident testing policy; any Local 17 steward injury form; Local 17 rescue or first-aid requirements beyond the agreement.",
    "Phone numbers to verify: OSHA Cleveland area office (216) 447-4194 (from the research page), OSHA 1-800-321-6742, Poison Control 1-800-222-1222."
  ],
  "tbcItems": [
    "Severed-part care: dry gauze, sealed bag on ice, never direct on ice (Bleeding page).",
    "When to release a pinned person before EMS arrives (Crushed page). No public guidance.",
    "Suspected spine injury: moving the person, and when they must be moved (Fall, Head pages).",
    "Body position after harness rescue and rescue handling (Harness page).",
    "Which burns need 911 or a burn center (Burn page).",
    "Arc flash eye care; power line distances; operator instructions (Eye, Electrical pages).",
    "Aspirin and naloxone: stocking and who may give them (CPR, Chest pain pages).",
    "Cold pack timing 20 to 30 minutes (Broken bone, Minor pages).",
    "Post-accident drug and alcohol test timing, BWC process (Notify page, company)."
  ]
};

export function scenarioById(id: string): Scenario | undefined {
  return SCENARIOS.find((scenario) => scenario.id === id);
}
