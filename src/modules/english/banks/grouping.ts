/**
 * INGLÉS → EXERCISES → Word Grouping (spec 10.6).
 *
 * Banco original: el enunciado muestra un grupo de palabras con una relación
 * clara (categoría, sinónimos, antónimos, asociación funcional, contexto o
 * clasificación profesional) y el usuario elige la única opción que encaja.
 * Todo el texto visible está en inglés (inglés americano).
 */
import type { EnglishBank } from "@/modules/english/types";

const SAME_GROUP = "Which word belongs to the same group?";
const CLOSEST = "Which word is most closely related to the following group?";
const COMPLETES = "Which word best completes the semantic group?";
const PAIR = "Which word completes the second pair in the same way as the first?";

export const GROUPING_BANK: EnglishBank = [
  // ───────────────────────── Level 1 · B1 ─────────────────────────
  {
    id: "wg-1-01",
    level: 1,
    prompt: SAME_GROUP,
    category: "Places (aviation)",
    stem: "Runway – Taxiway – Apron – _____",
    options: ["Hangar", "Passenger", "Weather", "Schedule"],
    answer: 0,
    explanation:
      "All the words are areas or facilities at an airport used by aircraft. A hangar is where aircraft are kept; a passenger is a person, and weather and schedule are not places.",
  },
  {
    id: "wg-1-02",
    level: 1,
    prompt: SAME_GROUP,
    category: "Professions",
    stem: "Doctor – Teacher – Engineer – _____",
    options: ["Hospital", "Lawyer", "Classroom", "Bridge"],
    answer: 1,
    explanation:
      "The group is made up of professions. A lawyer is a profession; hospital and classroom are workplaces, and a bridge is something an engineer might build.",
  },
  {
    id: "wg-1-03",
    level: 1,
    prompt: SAME_GROUP,
    category: "Time words",
    stem: "Monday – Wednesday – Friday – _____",
    options: ["January", "Summer", "Sunday", "Morning"],
    answer: 2,
    explanation:
      "These are days of the week, so Sunday fits. January is a month, summer is a season, and morning is a part of the day.",
  },
  {
    id: "wg-1-04",
    level: 1,
    prompt: SAME_GROUP,
    category: "Objects (travel)",
    stem: "Suitcase – Backpack – Handbag – _____",
    options: ["Passport", "Ticket", "Umbrella", "Briefcase"],
    answer: 3,
    explanation:
      "All the words are types of bags. A briefcase is a bag for documents; a passport, a ticket and an umbrella are things you might carry, but they are not bags.",
  },
  {
    id: "wg-1-05",
    level: 1,
    prompt: SAME_GROUP,
    category: "Weather",
    stem: "Rain – Snow – Wind – _____",
    options: ["Clock", "Fog", "Road", "Coat"],
    answer: 1,
    explanation:
      "The group contains weather conditions. Fog is a weather condition; a coat protects you from the weather but is not part of it.",
  },
  {
    id: "wg-1-06",
    level: 1,
    prompt: SAME_GROUP,
    category: "Transportation",
    stem: "Train – Bus – Taxi – _____",
    options: ["Station", "Driver", "Tram", "Ticket"],
    answer: 2,
    explanation:
      "These are means of public transportation (vehicles). A tram is a vehicle; a station is a place, a driver is a person, and a ticket is a document.",
  },
  {
    id: "wg-1-07",
    level: 1,
    prompt: SAME_GROUP,
    category: "Places (home)",
    stem: "Kitchen – Bedroom – Bathroom – _____",
    options: ["Living room", "Sofa", "Oven", "Shower"],
    answer: 0,
    explanation:
      "These are rooms in a house. The living room is a room; a sofa, an oven and a shower are things you find inside rooms.",
  },
  {
    id: "wg-1-08",
    level: 1,
    prompt: SAME_GROUP,
    category: "Tools",
    stem: "Hammer – Screwdriver – Wrench – _____",
    options: ["Nail", "Screw", "Toolbox", "Pliers"],
    answer: 3,
    explanation:
      "The group is hand tools. Pliers are a tool; nails and screws are materials that tools work on, and a toolbox is a container for tools.",
  },
  {
    id: "wg-1-09",
    level: 1,
    prompt: SAME_GROUP,
    category: "Directions",
    stem: "North – South – East – _____",
    options: ["Left", "West", "Up", "Middle"],
    answer: 1,
    explanation:
      "These are the four points of the compass, so the missing one is West. Left, up and middle describe position but are not compass points.",
  },
  {
    id: "wg-1-10",
    level: 1,
    prompt: SAME_GROUP,
    category: "Places (accommodation)",
    stem: "Hotel – Hostel – Motel – _____",
    options: ["Lobby", "Receptionist", "Inn", "Reservation"],
    answer: 2,
    explanation:
      "All the words are types of accommodation where travelers can stay. An inn is a small hotel; a lobby is part of a hotel, a receptionist is a person, and a reservation is a booking.",
  },
  {
    id: "wg-1-11",
    level: 1,
    prompt: SAME_GROUP,
    category: "Meals",
    stem: "Breakfast – Lunch – Dinner – _____",
    options: ["Menu", "Waiter", "Recipe", "Brunch"],
    answer: 3,
    explanation:
      "These are meals of the day. Brunch (a late-morning meal) is also a meal; a menu, a waiter and a recipe are related to food but are not meals.",
  },
  {
    id: "wg-1-12",
    level: 1,
    prompt: CLOSEST,
    category: "Synonyms",
    stem: "Happy – Glad – Cheerful – _____",
    options: ["Joyful", "Angry", "Tired", "Hungry"],
    answer: 0,
    explanation:
      'All the words mean "feeling pleased and in a good mood". Joyful has the same meaning; angry is the opposite, and tired and hungry describe physical states.',
  },
  {
    id: "wg-1-13",
    level: 1,
    prompt: SAME_GROUP,
    category: "Aircraft types",
    stem: "Airplane – Helicopter – Glider – _____",
    options: ["Airport", "Jet", "Pilot", "Wing"],
    answer: 1,
    explanation:
      "All the words are types of aircraft. A jet is an aircraft; an airport is a place, a pilot is a person, and a wing is only part of an aircraft.",
  },
  {
    id: "wg-1-14",
    level: 1,
    prompt: SAME_GROUP,
    category: "Colors",
    stem: "Red – Blue – Green – _____",
    options: ["Yellow", "Paint", "Dark", "Bright"],
    answer: 0,
    explanation:
      "These are colors, so Yellow fits. Dark and bright describe the shade of a color, and paint is a material.",
  },
  {
    id: "wg-1-15",
    level: 1,
    prompt: SAME_GROUP,
    category: "Clothing",
    stem: "Shirt – Jacket – Sweater – _____",
    options: ["Button", "Pocket", "Closet", "Coat"],
    answer: 3,
    explanation:
      "The group is items of clothing worn on the upper body. A coat is clothing; a button and a pocket are parts of clothes, and a closet is where clothes are kept.",
  },
  {
    id: "wg-1-16",
    level: 1,
    prompt: SAME_GROUP,
    category: "Parts of the body",
    stem: "Eye – Ear – Nose – _____",
    options: ["Mouth", "Hat", "Glasses", "Smell"],
    answer: 0,
    explanation:
      "These are parts of the face. The mouth is a part of the face; a hat and glasses are things you wear, and smell is a sense.",
  },
  {
    id: "wg-1-17",
    level: 1,
    prompt: SAME_GROUP,
    category: "Places (aviation)",
    stem: "Check-in – Security – Gate – _____",
    options: ["Seat belt", "Engine", "Customs", "Cockpit"],
    answer: 2,
    explanation:
      "These are areas or checkpoints that passengers pass through in an airport terminal. Customs is one of them; a seat belt, an engine and a cockpit are found on the aircraft.",
  },
  {
    id: "wg-1-18",
    level: 1,
    prompt: SAME_GROUP,
    category: "Food",
    stem: "Apple – Banana – Orange – _____",
    options: ["Carrot", "Potato", "Onion", "Pear"],
    answer: 3,
    explanation:
      "The group is fruit. A pear is a fruit; carrots, potatoes and onions are vegetables.",
  },

  // ───────────────────────── Level 2 · B1+ ─────────────────────────
  {
    id: "wg-2-01",
    level: 2,
    prompt: CLOSEST,
    category: "Functional association (cutting)",
    stem: "Scissors – Knife – Saw – _____",
    options: ["Hammer", "Razor", "Glue", "Ruler"],
    answer: 1,
    explanation:
      "All the items are used for cutting. A razor cuts hair; a hammer hits, glue joins things, and a ruler measures.",
  },
  {
    id: "wg-2-02",
    level: 2,
    prompt: CLOSEST,
    category: "Functional association (travel documents)",
    stem: "Ticket – Boarding pass – Passport – _____",
    options: ["Suitcase", "Seat", "Visa", "Gate"],
    answer: 2,
    explanation:
      "These are documents a traveler may need to show. A visa is a travel document; a suitcase, a seat and a gate are not documents.",
  },
  {
    id: "wg-2-03",
    level: 2,
    prompt: SAME_GROUP,
    category: "Professional classification (health)",
    stem: "Doctor – Nurse – Surgeon – _____",
    options: ["Patient", "Ambulance", "Medicine", "Paramedic"],
    answer: 3,
    explanation:
      "The group contains medical professionals. A paramedic provides emergency medical care; a patient receives care, and an ambulance and medicine are not people.",
  },
  {
    id: "wg-2-04",
    level: 2,
    prompt: SAME_GROUP,
    category: "Functional association (measuring instruments)",
    stem: "Thermometer – Barometer – Speedometer – _____",
    options: ["Altimeter", "Telescope", "Calendar", "Diameter"],
    answer: 0,
    explanation:
      "These are instruments that measure something (temperature, air pressure, speed). An altimeter measures altitude. A telescope magnifies distant objects, and a diameter is a measurement, not an instrument.",
  },
  {
    id: "wg-2-05",
    level: 2,
    prompt: SAME_GROUP,
    category: "Professional classification (flight crew)",
    stem: "Pilot – Co-pilot – Flight engineer – _____",
    options: ["Navigator", "Passenger", "Porter", "Customs officer"],
    answer: 0,
    explanation:
      "These are members of a flight crew who work on the flight deck. A navigator is part of that group; passengers travel, and porters and customs officers work on the ground.",
  },
  {
    id: "wg-2-06",
    level: 2,
    prompt: SAME_GROUP,
    category: "Parts of an object (aircraft)",
    stem: "Wing – Tail – Engine – _____",
    options: ["Runway", "Hangar", "Fuselage", "Terminal"],
    answer: 2,
    explanation:
      "These are parts of an aircraft. The fuselage is the main body of the aircraft; a runway, a hangar and a terminal are parts of an airport.",
  },
  {
    id: "wg-2-07",
    level: 2,
    prompt: CLOSEST,
    category: "Functional association (car controls)",
    stem: "Steering wheel – Brake – Accelerator – _____",
    options: ["Seat", "Garage", "Highway", "Clutch"],
    answer: 3,
    explanation:
      "These are the controls a driver uses to operate a car. The clutch is a control pedal; a seat is not a control, a garage is a building, and a highway is a road.",
  },
  {
    id: "wg-2-08",
    level: 2,
    prompt: SAME_GROUP,
    category: "Functional association (written communication)",
    stem: "Email – Letter – Text message – _____",
    options: ["Envelope", "Memo", "Stamp", "Mailbox"],
    answer: 1,
    explanation:
      "These are forms of written messages. A memo is a short written message used at work; an envelope, a stamp and a mailbox are used to send letters, but they are not messages.",
  },
  {
    id: "wg-2-09",
    level: 2,
    prompt: SAME_GROUP,
    category: "Context relation (courtroom)",
    stem: "Lawyer – Judge – Jury – _____",
    options: ["Prison", "Crime", "Witness", "Law"],
    answer: 2,
    explanation:
      "These are people who take part in a trial. A witness gives evidence in court; a prison is a place, a crime is an act, and the law is a system of rules.",
  },
  {
    id: "wg-2-10",
    level: 2,
    prompt: SAME_GROUP,
    category: "Geography (bodies of water)",
    stem: "Lake – River – Ocean – _____",
    options: ["Desert", "Valley", "Mountain", "Sea"],
    answer: 3,
    explanation:
      "All the words are bodies of water. A sea is a large body of salt water; deserts, valleys and mountains are land features.",
  },
  {
    id: "wg-2-11",
    level: 2,
    prompt: CLOSEST,
    category: "Professional classification (fire safety)",
    stem: "Fire extinguisher – Smoke detector – Emergency exit – _____",
    options: ["Fireplace", "Sprinkler", "Candle", "Lighter"],
    answer: 1,
    explanation:
      "These are fire safety features in a building. A sprinkler sprays water to put out fires; a fireplace, a candle and a lighter produce fire rather than protect against it.",
  },
  {
    id: "wg-2-12",
    level: 2,
    prompt: SAME_GROUP,
    category: "Tools (writing)",
    stem: "Pen – Pencil – Marker – _____",
    options: ["Crayon", "Notebook", "Paper", "Eraser"],
    answer: 0,
    explanation:
      "These are tools used for writing or drawing. A crayon is one of them; paper and notebooks are surfaces you write on, and an eraser removes writing.",
  },
  {
    id: "wg-2-13",
    level: 2,
    prompt: CLOSEST,
    category: "Context relation (illness)",
    stem: "Headache – Fever – Cough – _____",
    options: ["Medicine", "Doctor", "Pharmacy", "Sore throat"],
    answer: 3,
    explanation:
      "These are symptoms of illness. A sore throat is a symptom; medicine is a treatment, a doctor is a person, and a pharmacy is a store.",
  },
  {
    id: "wg-2-14",
    level: 2,
    prompt: SAME_GROUP,
    category: "Professions (construction)",
    stem: "Architect – Builder – Electrician – _____",
    options: ["Plumber", "Brick", "Cement", "Ladder"],
    answer: 0,
    explanation:
      "These are jobs in building and construction. A plumber installs water pipes; bricks and cement are materials, and a ladder is equipment.",
  },
  {
    id: "wg-2-15",
    level: 2,
    prompt: SAME_GROUP,
    category: "Units of measurement (length)",
    stem: "Inch – Foot – Mile – _____",
    options: ["Pound", "Yard", "Gallon", "Ounce"],
    answer: 1,
    explanation:
      "These are units for measuring length or distance. A yard is a unit of length; a pound and an ounce measure weight, and a gallon measures volume.",
  },
  {
    id: "wg-2-16",
    level: 2,
    prompt: SAME_GROUP,
    category: "Categories (musical instruments)",
    stem: "Violin – Guitar – Cello – _____",
    options: ["Drum", "Trumpet", "Harp", "Flute"],
    answer: 2,
    explanation:
      "These are string instruments. The harp also has strings; a drum is percussion, and the trumpet and the flute are wind instruments.",
  },
  {
    id: "wg-2-17",
    level: 2,
    prompt: SAME_GROUP,
    category: "Professional classification (hotel staff)",
    stem: "Receptionist – Concierge – Housekeeper – _____",
    options: ["Guest", "Lobby", "Suite", "Bellhop"],
    answer: 3,
    explanation:
      "These are members of hotel staff. A bellhop carries guests' luggage; a guest is a customer, and a lobby and a suite are parts of a hotel.",
  },
  {
    id: "wg-2-18",
    level: 2,
    prompt: CLOSEST,
    category: "Professional classification (cabin safety)",
    stem: "Seat belt – Life vest – Oxygen mask – _____",
    options: ["Escape slide", "Meal tray", "Headphones", "Magazine"],
    answer: 0,
    explanation:
      "These are pieces of safety equipment on an aircraft. An escape slide is used to evacuate passengers; a meal tray, headphones and a magazine are for comfort or entertainment.",
  },

  // ───────────────────────── Level 3 · B2 ─────────────────────────
  {
    id: "wg-3-01",
    level: 3,
    prompt: CLOSEST,
    category: "Synonyms",
    stem: "Accurate – Precise – Exact – _____",
    options: ["Correct", "Careless", "Uncertain", "Irregular"],
    answer: 0,
    explanation:
      'The words share the meaning "free from error". Correct has the same meaning; careless, uncertain and irregular suggest a lack of accuracy or consistency.',
  },
  {
    id: "wg-3-02",
    level: 3,
    prompt: CLOSEST,
    category: "Synonyms",
    stem: "Begin – Commence – Initiate – _____",
    options: ["Conclude", "Launch", "Delay", "Abandon"],
    answer: 1,
    explanation:
      'All the words mean "to start". Launch also means to start something, such as a project; conclude means to end, delay means to postpone, and abandon means to give up.',
  },
  {
    id: "wg-3-03",
    level: 3,
    prompt: CLOSEST,
    category: "Synonyms",
    stem: "Brief – Short – Concise – _____",
    options: ["Lengthy", "Detailed", "Succinct", "Vague"],
    answer: 2,
    explanation:
      'The words mean "using few words or lasting a short time". Succinct means briefly and clearly expressed; lengthy and detailed suggest the opposite, and vague means unclear.',
  },
  {
    id: "wg-3-04",
    level: 3,
    prompt: CLOSEST,
    category: "Synonyms",
    stem: "Ancient – Old – Antique – _____",
    options: ["Recent", "Modern", "Novel", "Vintage"],
    answer: 3,
    explanation:
      "The words describe things from long ago. Vintage refers to something old and of good quality; recent, modern and novel all describe things that are new.",
  },
  {
    id: "wg-3-05",
    level: 3,
    prompt: CLOSEST,
    category: "Synonyms",
    stem: "Courage – Bravery – Boldness – _____",
    options: ["Daring", "Caution", "Cowardice", "Panic"],
    answer: 0,
    explanation:
      "These nouns describe the quality of facing danger without fear. Daring has this meaning; cowardice is the opposite, and caution and panic are different reactions to danger.",
  },
  {
    id: "wg-3-06",
    level: 3,
    prompt: CLOSEST,
    category: "Synonyms",
    stem: "Expand – Increase – Grow – _____",
    options: ["Shrink", "Reduce", "Enlarge", "Decline"],
    answer: 2,
    explanation:
      'The words mean "to become or make bigger". Enlarge has this meaning; shrink, reduce and decline all mean to become smaller.',
  },
  {
    id: "wg-3-07",
    level: 3,
    prompt: CLOSEST,
    category: "Synonyms",
    stem: "Abundant – Plentiful – Ample – _____",
    options: ["Scarce", "Limited", "Rare", "Copious"],
    answer: 3,
    explanation:
      'These adjectives mean "more than enough". Copious means large in quantity; scarce, limited and rare suggest that there is not much of something.',
  },
  {
    id: "wg-3-08",
    level: 3,
    prompt: CLOSEST,
    category: "Synonyms (phrasal verbs)",
    stem: "Postpone – Delay – Defer – _____",
    options: ["Put off", "Bring forward", "Advance", "Hasten"],
    answer: 0,
    explanation:
      'The words mean "to move something to a later time". Put off has this meaning; bring forward and advance mean to move to an earlier time, and hasten means to speed up.',
  },
  {
    id: "wg-3-09",
    level: 3,
    prompt: CLOSEST,
    category: "Synonyms",
    stem: "Prohibit – Ban – Forbid – _____",
    options: ["Permit", "Bar", "Allow", "Authorize"],
    answer: 1,
    explanation:
      'The words mean "to not allow something officially". Bar can also mean to prohibit ("He was barred from entering"); permit, allow and authorize mean the opposite.',
  },
  {
    id: "wg-3-10",
    level: 3,
    prompt: CLOSEST,
    category: "Synonyms",
    stem: "Fragile – Delicate – Breakable – _____",
    options: ["Sturdy", "Durable", "Brittle", "Robust"],
    answer: 2,
    explanation:
      "The words describe things that can be damaged easily. Brittle means hard but easily broken; sturdy, durable and robust mean strong.",
  },
  {
    id: "wg-3-11",
    level: 3,
    prompt: PAIR,
    category: "Antonyms",
    stem: "Arrival – Departure | Ascent – _____",
    options: ["Climb", "Altitude", "Height", "Descent"],
    answer: 3,
    explanation:
      "The first pair are opposites, so the second pair must be opposites too. The opposite of ascent (going up) is descent (going down); climb is a synonym, and altitude and height are measurements.",
  },
  {
    id: "wg-3-12",
    level: 3,
    prompt: CLOSEST,
    category: "Synonyms",
    stem: "Inquire – Ask – Question – _____",
    options: ["Reply", "Query", "Answer", "Respond"],
    answer: 1,
    explanation:
      'The words mean "to ask for information". Query also means to ask a question; reply, answer and respond refer to giving information back.',
  },
  {
    id: "wg-3-13",
    level: 3,
    prompt: CLOSEST,
    category: "Synonyms",
    stem: "Necessary – Essential – Vital – _____",
    options: ["Crucial", "Trivial", "Optional", "Minor"],
    answer: 0,
    explanation:
      'These adjectives mean "extremely important or needed". Crucial shares this meaning; optional, trivial and minor describe things of little importance.',
  },
  {
    id: "wg-3-14",
    level: 3,
    prompt: CLOSEST,
    category: "Synonyms",
    stem: "Victory – Triumph – Success – _____",
    options: ["Defeat", "Failure", "Loss", "Win"],
    answer: 3,
    explanation:
      "The words refer to a positive result in a competition or effort. Win belongs to the group; defeat, failure and loss are the opposite.",
  },
  {
    id: "wg-3-15",
    level: 3,
    prompt: PAIR,
    category: "Antonyms",
    stem: "Generous – Selfish | Temporary – _____",
    options: ["Permanent", "Brief", "Momentary", "Short"],
    answer: 0,
    explanation:
      "The first pair are opposites. The opposite of temporary is permanent; brief, momentary and short are similar in meaning to temporary.",
  },
  {
    id: "wg-3-16",
    level: 3,
    prompt: CLOSEST,
    category: "Synonyms",
    stem: "Fatigue – Exhaustion – Tiredness – _____",
    options: ["Energy", "Weariness", "Vitality", "Alertness"],
    answer: 1,
    explanation:
      "These nouns describe the state of being very tired. Weariness has this meaning; energy, vitality and alertness describe the opposite state.",
  },
  {
    id: "wg-3-17",
    level: 3,
    prompt: CLOSEST,
    category: "Synonyms (business)",
    stem: "Customer – Client – Patron – _____",
    options: ["Supplier", "Vendor", "Purchaser", "Manufacturer"],
    answer: 2,
    explanation:
      "The words refer to a person who buys goods or services. A purchaser is a buyer; suppliers, vendors and manufacturers are on the selling or producing side.",
  },
  {
    id: "wg-3-18",
    level: 3,
    prompt: CLOSEST,
    category: "Synonyms",
    stem: "Cautious – Careful – Wary – _____",
    options: ["Reckless", "Hasty", "Careless", "Prudent"],
    answer: 3,
    explanation:
      "The words describe someone who avoids unnecessary risks. Prudent shares this meaning; reckless, hasty and careless describe acting without enough thought.",
  },

  // ───────────────────────── Level 4 · B2+ ─────────────────────────
  {
    id: "wg-4-01",
    level: 4,
    prompt: SAME_GROUP,
    category: "Context relation (phases of flight)",
    stem: "Takeoff – Climb – Cruise – _____",
    options: ["Runway", "Descent", "Altitude", "Cockpit"],
    answer: 1,
    explanation:
      "These are phases of a flight. Descent is the phase that follows the cruise; a runway and a cockpit are places, and altitude is a measurement.",
  },
  {
    id: "wg-4-02",
    level: 4,
    prompt: CLOSEST,
    category: "Professional classification (evaluation)",
    stem: "Audit – Inspection – Review – _____",
    options: ["Negligence", "Approval", "Scrutiny", "Disregard"],
    answer: 2,
    explanation:
      "The words describe forms of careful examination. Scrutiny means close, critical examination; approval is a possible result, and negligence and disregard mean a lack of attention.",
  },
  {
    id: "wg-4-03",
    level: 4,
    prompt: CLOSEST,
    category: "Synonyms",
    stem: "Hinder – Impede – Obstruct – _____",
    options: ["Assist", "Expedite", "Facilitate", "Hamper"],
    answer: 3,
    explanation:
      'The verbs mean "to make progress difficult". Hamper has the same meaning; assist, expedite and facilitate mean to help or speed up.',
  },
  {
    id: "wg-4-04",
    level: 4,
    prompt: CLOSEST,
    category: "Synonyms",
    stem: "Diligent – Industrious – Hard-working – _____",
    options: ["Assiduous", "Idle", "Lethargic", "Negligent"],
    answer: 0,
    explanation:
      "The words describe someone who works with steady effort. Assiduous means showing great care and persistence; idle, lethargic and negligent suggest the opposite.",
  },
  {
    id: "wg-4-05",
    level: 4,
    prompt: CLOSEST,
    category: "Synonyms",
    stem: "Frugal – Thrifty – Economical – _____",
    options: ["Lavish", "Extravagant", "Sparing", "Wasteful"],
    answer: 2,
    explanation:
      "The words describe someone who is careful not to spend or use too much. Sparing has this meaning; lavish, extravagant and wasteful mean spending or using too much.",
  },
  {
    id: "wg-4-06",
    level: 4,
    prompt: SAME_GROUP,
    category: "Professional classification (weather hazards)",
    stem: "Turbulence – Wind shear – Icing – _____",
    options: ["Sunshine", "Visibility", "Forecast", "Thunderstorm"],
    answer: 3,
    explanation:
      "These are weather hazards that can affect a flight. A thunderstorm is a hazard; sunshine is harmless, visibility is a measurement, and a forecast is a prediction.",
  },
  {
    id: "wg-4-07",
    level: 4,
    prompt: CLOSEST,
    category: "Synonyms (intensity)",
    stem: "Ecstatic – Elated – Overjoyed – _____",
    options: ["Content", "Jubilant", "Gloomy", "Indifferent"],
    answer: 1,
    explanation:
      "The words express extreme happiness. Jubilant has the same intensity; content means only mildly satisfied, gloomy means sad, and indifferent means not interested.",
  },
  {
    id: "wg-4-08",
    level: 4,
    prompt: PAIR,
    category: "Antonyms",
    stem: "Scarce – Abundant | Transparent – _____",
    options: ["Clear", "Visible", "Opaque", "Obvious"],
    answer: 2,
    explanation:
      "The first pair are opposites. The opposite of transparent (letting light through) is opaque; clear, visible and obvious are closer in meaning to transparent.",
  },
  {
    id: "wg-4-09",
    level: 4,
    prompt: CLOSEST,
    category: "Synonyms",
    stem: "Verify – Confirm – Validate – _____",
    options: ["Fabricate", "Speculate", "Assume", "Authenticate"],
    answer: 3,
    explanation:
      'The words mean "to establish that something is true or genuine". Authenticate shares this meaning; fabricate means to invent falsely, and speculate and assume involve no proof.',
  },
  {
    id: "wg-4-10",
    level: 4,
    prompt: CLOSEST,
    category: "Synonyms",
    stem: "Hostile – Aggressive – Belligerent – _____",
    options: ["Combative", "Amiable", "Placid", "Cordial"],
    answer: 0,
    explanation:
      "The words describe someone ready to fight or argue. Combative fits; amiable, placid and cordial describe friendly or calm behavior.",
  },
  {
    id: "wg-4-11",
    level: 4,
    prompt: SAME_GROUP,
    category: "Professional classification (human resources)",
    stem: "Recruitment – Onboarding – Training – _____",
    options: ["Invoice", "Appraisal", "Inventory", "Shipment"],
    answer: 1,
    explanation:
      "These are human resources processes related to employees. An appraisal is a formal evaluation of an employee's performance; invoices, inventory and shipments belong to finance and logistics.",
  },
  {
    id: "wg-4-12",
    level: 4,
    prompt: CLOSEST,
    category: "Synonyms",
    stem: "Meticulous – Thorough – Painstaking – _____",
    options: ["Scrupulous", "Hasty", "Sloppy", "Cursory"],
    answer: 0,
    explanation:
      "The words describe work done with great care and attention to detail. Scrupulous has this meaning; sloppy, hasty and cursory describe careless or quick work.",
  },
  {
    id: "wg-4-13",
    level: 4,
    prompt: CLOSEST,
    category: "Synonyms",
    stem: "Obsolete – Outdated – Antiquated – _____",
    options: ["Innovative", "Contemporary", "Cutting-edge", "Archaic"],
    answer: 3,
    explanation:
      "The words describe something no longer in use or old-fashioned. Archaic fits; innovative, contemporary and cutting-edge describe modern things.",
  },
  {
    id: "wg-4-14",
    level: 4,
    prompt: CLOSEST,
    category: "Abstract relation (clarity)",
    stem: "Lucid – Coherent – Articulate – _____",
    options: ["Intelligible", "Garbled", "Muddled", "Incoherent"],
    answer: 0,
    explanation:
      "The words describe speech or writing that is clear and easy to understand. Intelligible means able to be understood; garbled, muddled and incoherent mean confused or unclear.",
  },
  {
    id: "wg-4-15",
    level: 4,
    prompt: CLOSEST,
    category: "Context relation (planning)",
    stem: "Contingency plan – Backup – Fallback – _____",
    options: ["Deadline", "Target", "Alternative", "Outcome"],
    answer: 2,
    explanation:
      "The words refer to something prepared for use if the main plan fails. An alternative is another option; a deadline, a target and an outcome are not replacement plans.",
  },
  {
    id: "wg-4-16",
    level: 4,
    prompt: PAIR,
    category: "Antonyms",
    stem: "Explicit – Implicit | Voluntary – _____",
    options: ["Willing", "Optional", "Free", "Compulsory"],
    answer: 3,
    explanation:
      "The first pair are opposites. The opposite of voluntary (done by choice) is compulsory (required); willing, optional and free are related to choice.",
  },
  {
    id: "wg-4-17",
    level: 4,
    prompt: CLOSEST,
    category: "Synonyms (interpersonal skills)",
    stem: "Tactful – Diplomatic – Sensitive – _____",
    options: ["Considerate", "Blunt", "Tactless", "Brash"],
    answer: 0,
    explanation:
      "The words describe someone who handles people carefully so as not to upset them. Considerate fits; blunt, tactless and brash describe direct or insensitive behavior.",
  },
  {
    id: "wg-4-18",
    level: 4,
    prompt: CLOSEST,
    category: "Synonyms",
    stem: "Deteriorate – Decline – Worsen – _____",
    options: ["Improve", "Degenerate", "Recover", "Flourish"],
    answer: 1,
    explanation:
      'The verbs mean "to become worse". Degenerate has this meaning; improve, recover and flourish mean to get better.',
  },

  // ───────────────────────── Level 5 · C1 ─────────────────────────
  {
    id: "wg-5-01",
    level: 5,
    prompt: CLOSEST,
    category: "Synonyms (nuance)",
    stem: "Mitigate – Alleviate – Lessen – _____",
    options: ["Exacerbate", "Diminish", "Intensify", "Aggravate"],
    answer: 1,
    explanation:
      'The verbs mean "to make something less severe". Diminish shares this meaning; exacerbate, intensify and aggravate all mean to make something worse or stronger.',
  },
  {
    id: "wg-5-02",
    level: 5,
    prompt: CLOSEST,
    category: "Synonyms (nuance)",
    stem: "Ubiquitous – Pervasive – Omnipresent – _____",
    options: ["Rare", "Sporadic", "Prevalent", "Scarce"],
    answer: 2,
    explanation:
      "The words describe something found everywhere. Prevalent means widespread; rare, sporadic and scarce describe things that are uncommon or occasional.",
  },
  {
    id: "wg-5-03",
    level: 5,
    prompt: CLOSEST,
    category: "Synonyms (nuance)",
    stem: "Ephemeral – Transient – Fleeting – _____",
    options: ["Enduring", "Perpetual", "Lasting", "Momentary"],
    answer: 3,
    explanation:
      "The words describe things that last a very short time. Momentary fits; enduring, perpetual and lasting describe things that continue for a long time.",
  },
  {
    id: "wg-5-04",
    level: 5,
    prompt: CLOSEST,
    category: "Synonyms (nuance)",
    stem: "Candid – Frank – Forthright – _____",
    options: ["Outspoken", "Evasive", "Guarded", "Reticent"],
    answer: 0,
    explanation:
      "The words describe someone who speaks openly and honestly. Outspoken fits; evasive, guarded and reticent describe someone who avoids saying what they think.",
  },
  {
    id: "wg-5-05",
    level: 5,
    prompt: CLOSEST,
    category: "Abstract relation (attitudes)",
    stem: "Pragmatic – Practical – Realistic – _____",
    options: ["Idealistic", "Utopian", "Down-to-earth", "Quixotic"],
    answer: 2,
    explanation:
      "The words describe a sensible approach based on real conditions. Down-to-earth fits; idealistic, utopian and quixotic describe approaches based on ideals rather than reality.",
  },
  {
    id: "wg-5-06",
    level: 5,
    prompt: PAIR,
    category: "Antonyms (C1 vocabulary)",
    stem: "Benevolent – Malevolent | Verbose – _____",
    options: ["Laconic", "Wordy", "Garrulous", "Loquacious"],
    answer: 0,
    explanation:
      "The first pair are opposites. The opposite of verbose (using too many words) is laconic (using very few words); wordy, garrulous and loquacious are near-synonyms of verbose.",
  },
  {
    id: "wg-5-07",
    level: 5,
    prompt: CLOSEST,
    category: "Synonyms (nuance)",
    stem: "Obstinate – Intransigent – Unyielding – _____",
    options: ["Compliant", "Amenable", "Flexible", "Obdurate"],
    answer: 3,
    explanation:
      "The words describe a refusal to change one's position. Obdurate means stubbornly refusing to change; compliant, amenable and flexible mean willing to adapt or agree.",
  },
  {
    id: "wg-5-08",
    level: 5,
    prompt: CLOSEST,
    category: "Synonyms (nuance)",
    stem: "Augment – Amplify – Bolster – _____",
    options: ["Undermine", "Reinforce", "Erode", "Curtail"],
    answer: 1,
    explanation:
      'The verbs mean "to make something larger or stronger". Reinforce fits; undermine and erode mean to weaken, and curtail means to reduce or limit.',
  },
  {
    id: "wg-5-09",
    level: 5,
    prompt: SAME_GROUP,
    category: "Abstract relation (scientific method)",
    stem: "Hypothesis – Experiment – Analysis – _____",
    options: ["Superstition", "Opinion", "Conclusion", "Anecdote"],
    answer: 2,
    explanation:
      "These are stages of scientific research. The conclusion is the final stage; superstition, opinion and anecdote are not based on the scientific method.",
  },
  {
    id: "wg-5-10",
    level: 5,
    prompt: CLOSEST,
    category: "Synonyms (degree of attention)",
    stem: "Scrutinize – Dissect – Probe – _____",
    options: ["Skim", "Glance", "Overlook", "Analyze"],
    answer: 3,
    explanation:
      "The verbs describe examining something closely and in depth. Analyze fits; skim and glance describe looking quickly, and overlook means to fail to notice.",
  },
  {
    id: "wg-5-11",
    level: 5,
    prompt: CLOSEST,
    category: "Abstract relation (uncertainty)",
    stem: "Ambivalent – Torn – Undecided – _____",
    options: ["Resolute", "Conflicted", "Adamant", "Convinced"],
    answer: 1,
    explanation:
      "The words describe having mixed feelings and being unable to decide. Conflicted fits; resolute, adamant and convinced describe being certain and determined.",
  },
  {
    id: "wg-5-12",
    level: 5,
    prompt: CLOSEST,
    category: "Synonyms (nuance)",
    stem: "Lethargic – Sluggish – Listless – _____",
    options: ["Torpid", "Energetic", "Vibrant", "Zealous"],
    answer: 0,
    explanation:
      "The words describe a lack of energy or enthusiasm. Torpid means mentally or physically inactive; vibrant, energetic and zealous describe great energy or enthusiasm.",
  },
  {
    id: "wg-5-13",
    level: 5,
    prompt: PAIR,
    category: "Antonyms (abstract)",
    stem: "Wane – Wax | Ebb – _____",
    options: ["Recede", "Decline", "Fade", "Flow"],
    answer: 3,
    explanation:
      "Each pair contains opposites: the moon waxes and wanes, and the tide ebbs (goes out) and flows (comes in). Recede, decline and fade are similar in meaning to ebb.",
  },
  {
    id: "wg-5-14",
    level: 5,
    prompt: CLOSEST,
    category: "Synonyms (nuance)",
    stem: "Placate – Appease – Pacify – _____",
    options: ["Mollify", "Antagonize", "Provoke", "Incite"],
    answer: 0,
    explanation:
      'The verbs mean "to calm someone who is angry". Mollify shares this meaning; provoke, antagonize and incite mean to make someone angry or cause trouble.',
  },
  {
    id: "wg-5-15",
    level: 5,
    prompt: CLOSEST,
    category: "Abstract relation (ethics)",
    stem: "Integrity – Probity – Honesty – _____",
    options: ["Duplicity", "Rectitude", "Deceit", "Guile"],
    answer: 1,
    explanation:
      "The nouns describe strong moral principles and honesty. Rectitude means morally correct behavior; duplicity, deceit and guile all involve dishonesty.",
  },
  {
    id: "wg-5-16",
    level: 5,
    prompt: CLOSEST,
    category: "Abstract relation (communication)",
    stem: "Tacit – Implicit – Unspoken – _____",
    options: ["Explicit", "Overt", "Declared", "Implied"],
    answer: 3,
    explanation:
      "The words describe something understood without being stated directly. Implied fits; explicit, overt and declared describe things stated or shown openly.",
  },
  {
    id: "wg-5-17",
    level: 5,
    prompt: CLOSEST,
    category: "Abstract relation (dependence)",
    stem: "Contingent – Conditional – Dependent – _____",
    options: ["Reliant", "Independent", "Absolute", "Unconditional"],
    answer: 0,
    explanation:
      "The words describe something that depends on something else. Reliant fits; independent, absolute and unconditional describe things that do not depend on any condition.",
  },
  {
    id: "wg-5-18",
    level: 5,
    prompt: CLOSEST,
    category: "Professional classification (legal)",
    stem: "Exonerate – Acquit – Absolve – _____",
    options: ["Convict", "Indict", "Vindicate", "Condemn"],
    answer: 2,
    explanation:
      'The verbs mean "to declare someone free from blame or guilt". Vindicate fits; convict, indict and condemn all involve accusing or finding someone guilty.',
  },
];
