/* Replies for the metro ticket page in 10 languages, in each language's own script ("native") and in
   English letters ("roman"). q = quote {from, to, count, total, fare}; station names arrive already localised.
   Written by the team; please have native speakers review before real use. */
const LANGS = {
  en: { label: 'English', speech: 'en-IN', script: null },
  hi: { label: 'हिन्दी · Hindi', speech: 'hi-IN', script: 'devanagari' },
  mr: { label: 'मराठी · Marathi', speech: 'mr-IN', script: 'devanagari' },
  bn: { label: 'বাংলা · Bengali', speech: 'bn-IN', script: 'bengali' },
  ta: { label: 'தமிழ் · Tamil', speech: 'ta-IN', script: 'tamil' },
  te: { label: 'తెలుగు · Telugu', speech: 'te-IN', script: 'telugu' },
  gu: { label: 'ગુજરાતી · Gujarati', speech: 'gu-IN', script: 'gujarati' },
  pa: { label: 'ਪੰਜਾਬੀ · Punjabi', speech: 'pa-IN', script: 'gurmukhi' },
  kn: { label: 'ಕನ್ನಡ · Kannada', speech: 'kn-IN', script: 'kannada' },
  ml: { label: 'മലയാളം · Malayalam', speech: 'ml-IN', script: 'malayalam' },
};

const SAY = {
  en: {
    roman: {
      askTo: 'Where do you want to go?', askFrom: 'Which station are you starting from?',
      quote: (q) => `${q.from} to ${q.to}, ${q.count} ticket${q.count > 1 ? 's' : ''}, ₹${q.total}. Shall I book it?`,
      fare: (q) => `${q.from} to ${q.to} is about ₹${q.fare} per ticket.`,
      booked: 'Done! Your demo ticket is ready.', cancelled: 'Okay, cancelled.',
      unknown: 'I can book metro tickets. Try: Rajiv Chowk to Hauz Khas, two tickets.',
      pick: (o) => `Did you mean ${o.join(' or ')}?`, notFound: (h) => `I couldn't find "${h}". Which station is it?`,
      same: 'Both stations are the same. Where do you want to go?', swapped: 'Swapped.', needBoth: 'Tell me both stations first.',
    },
  },
  hi: {
    native: {
      askTo: 'कहाँ जाना है?', askFrom: 'किस स्टेशन से जाना है?',
      quote: (q) => `${q.from} से ${q.to}, ${q.count} टिकट, ₹${q.total}। बुक कर दूँ?`,
      fare: (q) => `${q.from} से ${q.to} लगभग ₹${q.fare} प्रति टिकट।`,
      booked: 'हो गया! आपका डेमो टिकट तैयार है।', cancelled: 'ठीक है, कैंसल कर दिया।',
      unknown: 'मैं मेट्रो टिकट बुक कर सकता हूँ। बोलिए: राजीव चौक से हौज़ ख़ास, दो टिकट।',
      pick: (o) => `${o.join(' या ')}?`, notFound: (h) => `"${h}" स्टेशन नहीं मिला। कौन सा स्टेशन?`,
      same: 'दोनों स्टेशन एक ही हैं। कहाँ जाना है?', swapped: 'उल्टा कर दिया।', needBoth: 'पहले दोनों स्टेशन बताइए।',
    },
    roman: {
      askTo: 'Kahan jaana hai?', askFrom: 'Kis station se jaana hai?',
      quote: (q) => `${q.from} se ${q.to}, ${q.count} ticket, ₹${q.total}. Book kar doon?`,
      fare: (q) => `${q.from} se ${q.to} lagbhag ₹${q.fare} per ticket.`,
      booked: 'Ho gaya! Aapka demo ticket ready hai.', cancelled: 'Theek hai, cancel kar diya.',
      unknown: 'Main metro ticket book kar sakta hoon. Boliye: Rajiv Chowk se Hauz Khas, do ticket.',
      pick: (o) => `${o.join(' ya ')}?`, notFound: (h) => `"${h}" station nahi mila. Kaunsa station?`,
      same: 'Dono station same hain. Kahan jaana hai?', swapped: 'Ulta kar diya.', needBoth: 'Pehle dono station bataiye.',
    },
  },
  mr: {
    native: {
      askTo: 'कुठे जायचं आहे?', askFrom: 'कोणत्या स्टेशनपासून?',
      quote: (q) => `${q.from} पासून ${q.to}, ${q.count} तिकिटं, ₹${q.total}. बुक करू का?`,
      fare: (q) => `${q.from} पासून ${q.to} साधारण ₹${q.fare} प्रति तिकीट.`,
      booked: 'झालं! तुमचं डेमो तिकीट तयार आहे.', cancelled: 'ठीक आहे, रद्द केलं.',
      unknown: 'मी मेट्रो तिकीट बुक करू शकतो. म्हणा: राजीव चौक पासून हौज खास.',
      pick: (o) => `${o.join(' की ')}?`, notFound: (h) => `"${h}" स्टेशन सापडलं नाही. कोणतं स्टेशन?`,
      same: 'दोन्ही स्टेशन एकच आहेत. कुठे जायचं आहे?', swapped: 'उलटं केलं.', needBoth: 'आधी दोन्ही स्टेशन सांगा.',
    },
    roman: {
      askTo: 'Kuthe jaycha aahe?', askFrom: 'Kontya station pasun?',
      quote: (q) => `${q.from} pasun ${q.to}, ${q.count} ticket, ₹${q.total}. Book karu ka?`,
      fare: (q) => `${q.from} pasun ${q.to} sadharan ₹${q.fare} per ticket.`,
      booked: 'Zala! Tumcha demo ticket tayar aahe.', cancelled: 'Thik aahe, cancel kela.',
      unknown: 'Mi metro ticket book karu shakto. Mhana: Rajiv Chowk pasun Hauz Khas.',
      pick: (o) => `${o.join(' ki ')}?`, notFound: (h) => `"${h}" station sapadla nahi. Kontya station?`,
      same: 'Donhi station ekach aahet. Kuthe jaycha aahe?', swapped: 'Ulta kela.', needBoth: 'Aadhi donhi station sanga.',
    },
  },
  bn: {
    native: {
      askTo: 'কোথায় যাবেন?', askFrom: 'কোন স্টেশন থেকে?',
      quote: (q) => `${q.from} থেকে ${q.to}, ${q.count}টা টিকিট, ₹${q.total}। বুক করব?`,
      fare: (q) => `${q.from} থেকে ${q.to} প্রায় ₹${q.fare} প্রতি টিকিট।`,
      booked: 'হয়ে গেছে! আপনার ডেমো টিকিট তৈরি।', cancelled: 'ঠিক আছে, বাতিল করলাম।',
      unknown: 'আমি মেট্রো টিকিট বুক করতে পারি। বলুন: রাজীব চক থেকে হৌজ খাস।',
      pick: (o) => `${o.join(' না ')}?`, notFound: (h) => `"${h}" স্টেশন পেলাম না। কোন স্টেশন?`,
      same: 'দুটো স্টেশন একই। কোথায় যাবেন?', swapped: 'উল্টে দিলাম।', needBoth: 'আগে দুটো স্টেশন বলুন।',
    },
    roman: {
      askTo: 'Kothay jaben?', askFrom: 'Kon station theke?',
      quote: (q) => `${q.from} theke ${q.to}, ${q.count}ta ticket, ₹${q.total}. Book korbo?`,
      fare: (q) => `${q.from} theke ${q.to} pray ₹${q.fare} proti ticket.`,
      booked: 'Hoye geche! Apnar demo ticket toiri.', cancelled: 'Thik ache, batil korlam.',
      unknown: 'Ami metro ticket book korte pari. Bolun: Rajiv Chowk theke Hauz Khas.',
      pick: (o) => `${o.join(' na ')}?`, notFound: (h) => `"${h}" station pelam na. Kon station?`,
      same: 'Duto station eki. Kothay jaben?', swapped: 'Ulte dilam.', needBoth: 'Age duto station bolun.',
    },
  },
  ta: {
    native: {
      askTo: 'எங்கே போகணும்?', askFrom: 'எந்த ஸ்டேஷனிலிருந்து?',
      quote: (q) => `${q.from} இலிருந்து ${q.to}, ${q.count} டிக்கெட், ₹${q.total}. புக் பண்ணட்டுமா?`,
      fare: (q) => `${q.from} இலிருந்து ${q.to} ஒரு டிக்கெட் சுமார் ₹${q.fare}.`,
      booked: 'முடிந்தது! உங்கள் டெமோ டிக்கெட் தயார்.', cancelled: 'சரி, ரத்து செய்தேன்.',
      unknown: 'நான் மெட்ரோ டிக்கெட் புக் செய்வேன். சொல்லுங்க: ராஜீவ் சௌக் இலிருந்து ஹவுஸ் காஸ்.',
      pick: (o) => `${o.join(' அல்லது ')}?`, notFound: (h) => `"${h}" ஸ்டேஷன் கிடைக்கல. எந்த ஸ்டேஷன்?`,
      same: 'ரெண்டும் ஒரே ஸ்டேஷன். எங்கே போகணும்?', swapped: 'மாத்திட்டேன்.', needBoth: 'முதல்ல ரெண்டு ஸ்டேஷனும் சொல்லுங்க.',
    },
    roman: {
      askTo: 'Enga poganum?', askFrom: 'Endha station la irundhu?',
      quote: (q) => `${q.from} la irundhu ${q.to}, ${q.count} ticket, ₹${q.total}. Book pannatuma?`,
      fare: (q) => `${q.from} la irundhu ${q.to} oru ticket ₹${q.fare}.`,
      booked: 'Mudinjiduchu! Demo ticket ready.', cancelled: 'Sari, cancel panniten.',
      unknown: 'Metro ticket book panna mudiyum. Sollunga: Rajiv Chowk la irundhu Hauz Khas.',
      pick: (o) => `${o.join(' illa ')}?`, notFound: (h) => `"${h}" station kidaikala. Endha station?`,
      same: 'Rendum ore station. Enga poganum?', swapped: 'Maathiten.', needBoth: 'Rendu station-um sollunga.',
    },
  },
  te: {
    native: {
      askTo: 'ఎక్కడికి వెళ్ళాలి?', askFrom: 'ఏ స్టేషన్ నుంచి?',
      quote: (q) => `${q.from} నుంచి ${q.to}, ${q.count} టికెట్లు, ₹${q.total}. బుక్ చేయనా?`,
      fare: (q) => `${q.from} నుంచి ${q.to} ఒక టికెట్ సుమారు ₹${q.fare}.`,
      booked: 'అయిపోయింది! మీ డెమో టికెట్ సిద్ధం.', cancelled: 'సరే, రద్దు చేశాను.',
      unknown: 'నేను మెట్రో టికెట్ బుక్ చేయగలను. చెప్పండి: రాజీవ్ చౌక్ నుంచి హౌజ్ ఖాస్.',
      pick: (o) => `${o.join(' లేదా ')}?`, notFound: (h) => `"${h}" స్టేషన్ దొరకలేదు. ఏ స్టేషన్?`,
      same: 'రెండూ ఒకే స్టేషన్. ఎక్కడికి వెళ్ళాలి?', swapped: 'మార్చాను.', needBoth: 'ముందు రెండు స్టేషన్లు చెప్పండి.',
    },
    roman: {
      askTo: 'Ekkadiki vellali?', askFrom: 'E station nunchi?',
      quote: (q) => `${q.from} nunchi ${q.to}, ${q.count} tickets, ₹${q.total}. Book cheyyana?`,
      fare: (q) => `${q.from} nunchi ${q.to} oka ticket sumaru ₹${q.fare}.`,
      booked: 'Ayipoyindi! Mee demo ticket siddham.', cancelled: 'Sare, raddu chesanu.',
      unknown: 'Nenu metro ticket book cheyagalanu. Cheppandi: Rajiv Chowk nunchi Hauz Khas.',
      pick: (o) => `${o.join(' leda ')}?`, notFound: (h) => `"${h}" station dorakaledu. E station?`,
      same: 'Rendu oke station. Ekkadiki vellali?', swapped: 'Marchanu.', needBoth: 'Mundu rendu stations cheppandi.',
    },
  },
  gu: {
    native: {
      askTo: 'ક્યાં જવું છે?', askFrom: 'કયા સ્ટેશનથી?',
      quote: (q) => `${q.from} થી ${q.to}, ${q.count} ટિકિટ, ₹${q.total}. બુક કરું?`,
      fare: (q) => `${q.from} થી ${q.to} લગભગ ₹${q.fare} પ્રતિ ટિકિટ.`,
      booked: 'થઈ ગયું! તમારી ડેમો ટિકિટ તૈયાર છે.', cancelled: 'ઠીક છે, રદ કર્યું.',
      unknown: 'હું મેટ્રો ટિકિટ બુક કરી શકું છું. બોલો: રાજીવ ચોક થી હૌઝ ખાસ.',
      pick: (o) => `${o.join(' કે ')}?`, notFound: (h) => `"${h}" સ્ટેશન મળ્યું નહીં. કયું સ્ટેશન?`,
      same: 'બંને સ્ટેશન એક જ છે. ક્યાં જવું છે?', swapped: 'ઊલટું કર્યું.', needBoth: 'પહેલા બંને સ્ટેશન કહો.',
    },
    roman: {
      askTo: 'Kya javu che?', askFrom: 'Kaya station thi?',
      quote: (q) => `${q.from} thi ${q.to}, ${q.count} ticket, ₹${q.total}. Book karu?`,
      fare: (q) => `${q.from} thi ${q.to} lagbhag ₹${q.fare} prati ticket.`,
      booked: 'Thai gayu! Tamari demo ticket taiyar che.', cancelled: 'Thik che, rad karyu.',
      unknown: 'Hu metro ticket book kari shaku chu. Bolo: Rajiv Chowk thi Hauz Khas.',
      pick: (o) => `${o.join(' ke ')}?`, notFound: (h) => `"${h}" station malyu nahi. Kayu station?`,
      same: 'Banne station ek j che. Kya javu che?', swapped: 'Ultu karyu.', needBoth: 'Pehla banne station kaho.',
    },
  },
  pa: {
    native: {
      askTo: 'ਕਿੱਥੇ ਜਾਣਾ ਹੈ?', askFrom: 'ਕਿਹੜੇ ਸਟੇਸ਼ਨ ਤੋਂ?',
      quote: (q) => `${q.from} ਤੋਂ ${q.to}, ${q.count} ਟਿਕਟਾਂ, ₹${q.total}। ਬੁੱਕ ਕਰ ਦਿਆਂ?`,
      fare: (q) => `${q.from} ਤੋਂ ${q.to} ਲਗਭਗ ₹${q.fare} ਪ੍ਰਤੀ ਟਿਕਟ।`,
      booked: 'ਹੋ ਗਿਆ! ਤੁਹਾਡੀ ਡੈਮੋ ਟਿਕਟ ਤਿਆਰ ਹੈ।', cancelled: 'ਠੀਕ ਹੈ, ਰੱਦ ਕਰ ਦਿੱਤਾ।',
      unknown: 'ਮੈਂ ਮੈਟਰੋ ਟਿਕਟ ਬੁੱਕ ਕਰ ਸਕਦਾ ਹਾਂ। ਬੋਲੋ: ਰਾਜੀਵ ਚੌਕ ਤੋਂ ਹੌਜ਼ ਖ਼ਾਸ।',
      pick: (o) => `${o.join(' ਜਾਂ ')}?`, notFound: (h) => `"${h}" ਸਟੇਸ਼ਨ ਨਹੀਂ ਮਿਲਿਆ। ਕਿਹੜਾ ਸਟੇਸ਼ਨ?`,
      same: 'ਦੋਵੇਂ ਸਟੇਸ਼ਨ ਇੱਕੋ ਹਨ। ਕਿੱਥੇ ਜਾਣਾ ਹੈ?', swapped: 'ਉਲਟਾ ਕਰ ਦਿੱਤਾ।', needBoth: 'ਪਹਿਲਾਂ ਦੋਵੇਂ ਸਟੇਸ਼ਨ ਦੱਸੋ।',
    },
    roman: {
      askTo: 'Kithe jaana hai?', askFrom: 'Kehde station ton?',
      quote: (q) => `${q.from} ton ${q.to}, ${q.count} ticketan, ₹${q.total}. Book kar diyan?`,
      fare: (q) => `${q.from} ton ${q.to} lagbhag ₹${q.fare} prati ticket.`,
      booked: 'Ho gaya! Tuhadi demo ticket tayar hai.', cancelled: 'Theek hai, radd kar ditta.',
      unknown: 'Main metro ticket book kar sakda haan. Bolo: Rajiv Chowk ton Hauz Khas.',
      pick: (o) => `${o.join(' jaan ')}?`, notFound: (h) => `"${h}" station nahi milya. Kehda station?`,
      same: 'Dove station ikko hain. Kithe jaana hai?', swapped: 'Ulta kar ditta.', needBoth: 'Pehlan dove station dasso.',
    },
  },
  kn: {
    native: {
      askTo: 'ಎಲ್ಲಿಗೆ ಹೋಗಬೇಕು?', askFrom: 'ಯಾವ ಸ್ಟೇಷನ್ ಇಂದ?',
      quote: (q) => `${q.from} ಇಂದ ${q.to}, ${q.count} ಟಿಕೆಟ್, ₹${q.total}. ಬುಕ್ ಮಾಡಲಾ?`,
      fare: (q) => `${q.from} ಇಂದ ${q.to} ಒಂದು ಟಿಕೆಟ್ ಸುಮಾರು ₹${q.fare}.`,
      booked: 'ಆಯ್ತು! ನಿಮ್ಮ ಡೆಮೊ ಟಿಕೆಟ್ ಸಿದ್ಧ.', cancelled: 'ಸರಿ, ರದ್ದು ಮಾಡಿದೆ.',
      unknown: 'ನಾನು ಮೆಟ್ರೋ ಟಿಕೆಟ್ ಬುಕ್ ಮಾಡಬಲ್ಲೆ. ಹೇಳಿ: ರಾಜೀವ್ ಚೌಕ್ ಇಂದ ಹೌಜ್ ಖಾಸ್.',
      pick: (o) => `${o.join(' ಅಥವಾ ')}?`, notFound: (h) => `"${h}" ಸ್ಟೇಷನ್ ಸಿಗಲಿಲ್ಲ. ಯಾವ ಸ್ಟೇಷನ್?`,
      same: 'ಎರಡೂ ಒಂದೇ ಸ್ಟೇಷನ್. ಎಲ್ಲಿಗೆ ಹೋಗಬೇಕು?', swapped: 'ಉಲ್ಟಾ ಮಾಡಿದೆ.', needBoth: 'ಮೊದಲು ಎರಡೂ ಸ್ಟೇಷನ್ ಹೇಳಿ.',
    },
    roman: {
      askTo: 'Ellige hogbeku?', askFrom: 'Yava station inda?',
      quote: (q) => `${q.from} inda ${q.to}, ${q.count} ticket, ₹${q.total}. Book maadla?`,
      fare: (q) => `${q.from} inda ${q.to} ondu ticket sumaaru ₹${q.fare}.`,
      booked: 'Aaytu! Nimma demo ticket siddha.', cancelled: 'Sari, raddu maadide.',
      unknown: 'Naanu metro ticket book maadaballe. Heli: Rajiv Chowk inda Hauz Khas.',
      pick: (o) => `${o.join(' athava ')}?`, notFound: (h) => `"${h}" station sigalilla. Yava station?`,
      same: 'Eradu onde station. Ellige hogbeku?', swapped: 'Ulta maadide.', needBoth: 'Modalu eradu station heli.',
    },
  },
  ml: {
    native: {
      askTo: 'എവിടേക്കാണ് പോകേണ്ടത്?', askFrom: 'ഏത് സ്റ്റേഷനിൽ നിന്ന്?',
      quote: (q) => `${q.from} ൽ നിന്ന് ${q.to}, ${q.count} ടിക്കറ്റ്, ₹${q.total}. ബുക്ക് ചെയ്യട്ടെ?`,
      fare: (q) => `${q.from} ൽ നിന്ന് ${q.to} ഒരു ടിക്കറ്റിന് ഏകദേശം ₹${q.fare}.`,
      booked: 'കഴിഞ്ഞു! നിങ്ങളുടെ ഡെമോ ടിക്കറ്റ് തയ്യാർ.', cancelled: 'ശരി, റദ്ദാക്കി.',
      unknown: 'എനിക്ക് മെട്രോ ടിക്കറ്റ് ബുക്ക് ചെയ്യാം. പറയൂ: രാജീവ് ചൗക്കിൽ നിന്ന് ഹൗസ് ഖാസ്.',
      pick: (o) => `${o.join(' അല്ലെങ്കിൽ ')}?`, notFound: (h) => `"${h}" സ്റ്റേഷൻ കണ്ടില്ല. ഏത് സ്റ്റേഷൻ?`,
      same: 'രണ്ടും ഒരേ സ്റ്റേഷൻ. എവിടേക്കാണ് പോകേണ്ടത്?', swapped: 'തിരിച്ചിട്ടു.', needBoth: 'ആദ്യം രണ്ട് സ്റ്റേഷനും പറയൂ.',
    },
    roman: {
      askTo: 'Evidekkanu pokendathu?', askFrom: 'Ethu station il ninnu?',
      quote: (q) => `${q.from} il ninnu ${q.to}, ${q.count} ticket, ₹${q.total}. Book cheyyatte?`,
      fare: (q) => `${q.from} il ninnu ${q.to} oru ticketinu ekadesham ₹${q.fare}.`,
      booked: 'Kazhinju! Ningalude demo ticket thayyar.', cancelled: 'Sheri, raddakki.',
      unknown: 'Enikku metro ticket book cheyyam. Parayu: Rajiv Chowk il ninnu Hauz Khas.',
      pick: (o) => `${o.join(' allenkil ')}?`, notFound: (h) => `"${h}" station kandilla. Ethu station?`,
      same: 'Randum ore station. Evidekkanu pokendathu?', swapped: 'Thirichittu.', needBoth: 'Aadyam randu stationum parayu.',
    },
  },
};

// Guess the language of what someone typed or said (for "Auto")
const SCRIPT_LANG = [[/[ঀ-৿]/, 'bn'], [/[਀-੿]/, 'pa'], [/[઀-૿]/, 'gu'], [/[஀-௿]/, 'ta'],
  [/[ఀ-౿]/, 'te'], [/[ಀ-೿]/, 'kn'], [/[ഀ-ൿ]/, 'ml']];
const ROMAN_HINTS = [
  ['mr', /\b(pasun|paryant|jaycha|aahe|dya|kiti|nako|kara|aamhi|aahot)\b/i],
  ['bn', /\b(theke|jabo|din|koto|taka|thak|amra|koro|lagbe|achi)\b/i],
  ['te', /\b(nunchi|vellali|kavali|entha|vaddu|cheyyandi|avunu|memu|mandi)\b/i],
  ['gu', /\b(thi|sudhi|javu|che|aapo|ketla|rehva|barabar|mare|chhiye)\b/i],
  ['pa', /\b(ton|dena|kinne|rehn|assi|jane|diyan|ticketan|ji)\b/i],
  ['kn', /\b(inda|ge|hogbeku|kodi|eshtu|beda|houdu|maadi|naavu)\b/i],
  ['ml', /\b(ninnu|lekku|pokanam|venam|ethra|venda|athe|cheyyu|njan|njangal)\b/i],
  ['ta', /\b(irundhu|poganum|venum|evlo|venaam|aamaa|pannunga|enga|oru|rendu|moonu|naalu|anju|ku|la|irukkom|maathi)\b/i],
  ['hi', /\b(se|hai|jaana|jana|mujhe|kitna|kitne|haan|nahi|chahiye|karo|kar|ka|ke|tak|bhaiya|ulta|ek|do|teen|log|rehne|chalo|theek)\b/i],
  ['en', /\b(to|from|please|want|go|yes|no|how|much|book it|the|we|are|people|tickets|cancel|reverse)\b/i],
];
function detectLanguage(text, current = 'en') {
  for (const [re, lang] of SCRIPT_LANG) if (re.test(text)) return { lang, native: true };
  if (/[ऀ-ॿ]/.test(text)) return { lang: /(पासून|पर्यंत|आहे|द्या|नको|जायचं)/.test(text) ? 'mr' : current === 'mr' ? 'mr' : 'hi', native: true };
  for (const [lang, re] of ROMAN_HINTS) if (re.test(text)) return { lang, native: false };
  return { lang: current, native: false };
}
