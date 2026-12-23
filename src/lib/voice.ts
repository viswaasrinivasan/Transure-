import type { PaymentClaim } from '../shared/types.ts';
import { LANGUAGES, type AppLang } from '../i18n/types.ts';

export type VoiceLang = string;

const VOICE_PREF_KEY = 'transure_voice_enabled_v1';
const VOICE_LANG_KEY = 'transure_voice_lang_v1';

export function isSpeechSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function loadVoiceEnabled(): boolean {
  try {
    const val = localStorage.getItem(VOICE_PREF_KEY);
    if (val === null) return true;
    return val === 'true';
  } catch {
    return true;
  }
}

export function saveVoiceEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(VOICE_PREF_KEY, String(enabled));
  } catch {
    // Ignore storage errors
  }
}

export function loadVoiceLang(): VoiceLang {
  try {
    const val = localStorage.getItem(VOICE_LANG_KEY);
    if (val) return val;
  } catch {
    // Ignore storage errors
  }
  return 'en-IN';
}

export function saveVoiceLang(lang: VoiceLang): void {
  try {
    localStorage.setItem(VOICE_LANG_KEY, lang);
  } catch {
    // Ignore storage errors
  }
}

function resolveAppLang(lang: string): AppLang {
  const lower = lang.toLowerCase();
  const byCode = LANGUAGES.find((l) => l.code.toLowerCase() === lower);
  if (byCode) return byCode.code;
  const byLocale = LANGUAGES.find((l) => l.voiceLocale.toLowerCase() === lower);
  if (byLocale) return byLocale.code;
  const prefix = lower.split('-')[0];
  const byPrefix = LANGUAGES.find((l) => l.code.toLowerCase() === prefix);
  if (byPrefix) return byPrefix.code;
  return 'en';
}

function resolveLocale(lang: string): string {
  const byCode = LANGUAGES.find((l) => l.code === lang);
  return byCode ? byCode.voiceLocale : lang;
}

export function buildVerdictSpeechText(claim: PaymentClaim, lang: VoiceLang): string {
  const appLang = resolveAppLang(lang);
  const amt = Number.isInteger(claim.claimedAmount)
    ? String(claim.claimedAmount)
    : claim.claimedAmount.toFixed(2);
  const bankAmt =
    claim.bankAmount !== null
      ? Number.isInteger(claim.bankAmount)
        ? String(claim.bankAmount)
        : claim.bankAmount.toFixed(2)
      : null;

  switch (appLang) {
    case 'hi':
    case 'mai':
      switch (claim.outcome) {
        case 'VERIFIED':
          return `भुगतान सत्यापित है। ${amt} रुपये बैंक फीड में मिल गए हैं।`;
        case 'AMOUNT_MISMATCH':
          return `सावधान। रकम मेल नहीं खाती। दावा ${amt} रुपये का है, लेकिन बैंक में ${bankAmt ?? 'अलग'} रुपये आए हैं।`;
        case 'NOT_FOUND':
          return `भुगतान सत्यापित नहीं है। यह रेफरेंस बैंक फीड में नहीं मिला। स्क्रीनशॉट पर भरोसा न करें।`;
        case 'DUPLICATE':
          return `सावधान। यह रेफरेंस पहले ही इस्तेमाल हो चुका है। दूसरा भुगतान लें।`;
        case 'EXPIRED':
          return `भुगतान सत्यापित नहीं है। यह लेन-देन पाँच मिनट से पुराना है।`;
        case 'FAILED_OR_PENDING':
          return claim.bankStatus === 'PENDING'
            ? `भुगतान अभी पेंडिंग है। पैसा खाते में आने तक सामान न दें।`
            : `भुगतान फेल हो गया है। खाते में कोई पैसा नहीं आया है।`;
      }
      break;
    case 'ta':
      switch (claim.outcome) {
        case 'VERIFIED':
          return `கட்டணம் சரிபார்க்கப்பட்டது. ${amt} ரூபாய் உறுதி செய்யப்பட்டது.`;
        case 'AMOUNT_MISMATCH':
          return `எச்சரிக்கை. தொகை பொருந்தவில்லை. கோரப்பட்டது ${amt} ரூபாய், வங்கியில் உள்ளது ${bankAmt ?? 'வேறு'} ரூபாய்.`;
        case 'NOT_FOUND':
          return `சரிபார்க்கப்படவில்லை. இந்த பரிவர்த்தனை வங்கிப் பதிவில் இல்லை.`;
        case 'DUPLICATE':
          return `எச்சரிக்கை. இந்த குறிப்பு எண் ஏற்கனவே பயன்படுத்தப்பட்டது.`;
        case 'EXPIRED':
          return `சரிபார்க்கப்படவில்லை. இந்த பரிவர்த்தனை ஐந்து நிமிடங்களுக்கு முந்தையது.`;
        case 'FAILED_OR_PENDING':
          return claim.bankStatus === 'PENDING'
            ? `கட்டணம் நிலுவையில் உள்ளது. பணம் வரும் வரை பொருட்களை வழங்க வேண்டாம்.`
            : `கட்டணம் தோல்வியடைந்தது. பணம் வரவில்லை.`;
      }
      break;
    case 'te':
      switch (claim.outcome) {
        case 'VERIFIED':
          return `చెల్లింపు ధృవీకరించబడింది. ${amt} రూపాయలు నిర్ధారించబడ్డాయి.`;
        case 'AMOUNT_MISMATCH':
          return `హెచ్చరిక. మొత్తం సరిపోలలేదు. క్లెయిమ్ ${amt} రూపాయలు, బ్యాంకులో ${bankAmt ?? 'వేరే'} రూపాయలు.`;
        case 'NOT_FOUND':
          return `ధృవీకరించబడలేదు. ఈ లావాదేవీ బ్యాంక్ ఫీడ్‌లో లేదు.`;
        case 'DUPLICATE':
          return `హెచ్చరిక. ఈ రిఫరెన్స్ ఇప్పటికే ఉపయోగించబడింది.`;
        case 'EXPIRED':
          return `ధృవీకరించబడలేదు. ఈ లావాదేవీ ఐదు నిమిషాల కంటే పాతది.`;
        case 'FAILED_OR_PENDING':
          return claim.bankStatus === 'PENDING'
            ? `చెల్లింపు పెండింగ్‌లో ఉంది. డబ్బు వచ్చేవరకు వస్తువులు ఇవ్వకండి.`
            : `చెల్లింపు విఫలమైంది. డబ్బు జమ కాలేదు.`;
      }
      break;
    case 'mr':
    case 'kok':
      switch (claim.outcome) {
        case 'VERIFIED':
          return `पेमेंट सत्यापित आहे. ${amt} रुपये बँक फीडमध्ये मिळाले आहेत.`;
        case 'AMOUNT_MISMATCH':
          return `सावधान. रक्कम जुळत नाही. दावा ${amt} रुपये आहे, पण बँकेत ${bankAmt ?? 'वेगळी'} रक्कम आहे.`;
        case 'NOT_FOUND':
          return `सत्यापित नाही. हा व्यवहार बँक फीडमध्ये सापडला नाही.`;
        case 'DUPLICATE':
          return `सावधान. हा रेफरन्स आधीच वापरला गेला आहे.`;
        case 'EXPIRED':
          return `सत्यापित नाही. हा व्यवहार पाच मिनिटांपेक्षा जुना आहे.`;
        case 'FAILED_OR_PENDING':
          return claim.bankStatus === 'PENDING'
            ? `पेमेंट प्रलंबित आहे. पैसे येईपर्यंत वस्तू देऊ नका.`
            : `पेमेंट अयशस्वी झाले आहे.`;
      }
      break;
    case 'bn':
    case 'as':
    case 'mni':
      switch (claim.outcome) {
        case 'VERIFIED':
          return `পেমেন্ট যাচাই হয়েছে। ${amt} টাকা নিশ্চিত হয়েছে।`;
        case 'AMOUNT_MISMATCH':
          return `সাবধান। পরিমাণে অমিল। দাবি ${amt} টাকা, ব্যাংকে এসেছে ${bankAmt ?? 'ভিন্ন'} টাকা।`;
        case 'NOT_FOUND':
          return `যাচাই হয়নি। এই লেনদেন ব্যাংক ফিডে পাওয়া যায়নি।`;
        case 'DUPLICATE':
          return `সাবধান। এই রেফারেন্সটি আগেই ব্যবহৃত হয়েছে।`;
        case 'EXPIRED':
          return `যাচাই হয়নি। এই লেনদেন পাঁচ মিনিটের বেশি পুরোনো।`;
        case 'FAILED_OR_PENDING':
          return claim.bankStatus === 'PENDING'
            ? `পেমেন্ট পেন্ডিং আছে। টাকা না আসা পর্যন্ত পণ্য দেবেন না।`
            : `পেমেন্ট ব্যর্থ হয়েছে।`;
      }
      break;
    case 'gu':
      switch (claim.outcome) {
        case 'VERIFIED':
          return `ચુકવણી ચકાસાઈ ગઈ છે. ${amt} રૂપિયા મળી ગયા છે.`;
        case 'AMOUNT_MISMATCH':
          return `સાવધાન. રકમ મળતી નથી. દાવો ${amt} રૂપિયા, બેંકમાં ${bankAmt ?? 'અલગ'} રૂપિયા.`;
        case 'NOT_FOUND':
          return `ચકાસાયેલ નથી. આ વ્યવહાર બેંક ફીડમાં મળ્યો નથી.`;
        case 'DUPLICATE':
          return `સાવધાન. આ રેફરન્સ પહેલાથી વપરાઈ ગયો છે.`;
        case 'EXPIRED':
          return `ચકાસાયેલ નથી. આ વ્યવહાર પાંચ મિનિટથી જૂનો છે.`;
        case 'FAILED_OR_PENDING':
          return claim.bankStatus === 'PENDING'
            ? `ચુકવણી પેન્ડિંગ છે. પૈસા આવે ત્યાં સુધી માલ આપશો નહીં.`
            : `ચુકવણી નિષ્ફળ ગઈ છે.`;
      }
      break;
    case 'kn':
      switch (claim.outcome) {
        case 'VERIFIED':
          return `ಪಾವತಿ ಪರಿಶೀಲಿಸಲಾಗಿದೆ. ${amt} ರೂಪಾಯಿಗಳು ಖಚಿತಗೊಂಡಿವೆ.`;
        case 'AMOUNT_MISMATCH':
          return `ಎಚ್ಚರಿಕೆ. ಮೊತ್ತ ಹೊಂದಿಕೆಯಾಗುತ್ತಿಲ್ಲ. ಕ್ಲೈಮ್ ${amt}, ಬ್ಯಾಂಕಿನಲ್ಲಿ ${bankAmt ?? 'ಬೇರೆ'}.`;
        case 'NOT_FOUND':
          return `ಪರಿಶೀಲಿಸಿಲ್ಲ. ಈ ವ್ಯವಹಾರ ಬ್ಯಾಂಕ್ ಫೀಡ್‌ನಲ್ಲಿ ಕಂಡುಬಂದಿಲ್ಲ.`;
        case 'DUPLICATE':
          return `ಎಚ್ಚರಿಕೆ. ಈ ರೆಫರೆನ್ಸ್ ಈಗಾಗಲೇ ಬಳಸಲಾಗಿದೆ.`;
        case 'EXPIRED':
          return `ಪರಿಶೀಲಿಸಿಲ್ಲ. ಈ ವ್ಯವಹಾರ ಐದು ನಿಮಿಷಕ್ಕಿಂತ ಹಳೆಯದು.`;
        case 'FAILED_OR_PENDING':
          return claim.bankStatus === 'PENDING'
            ? `ಪಾವತಿ ಬಾಕಿ ಇದೆ. ಹಣ ಬರುವವರೆಗೆ ಸರಕು ನೀಡಬೇಡಿ.`
            : `ಪಾವತಿ ವಿಫಲವಾಗಿದೆ.`;
      }
      break;
    case 'ml':
      switch (claim.outcome) {
        case 'VERIFIED':
          return `പേയ്‌മെന്റ് സ്ഥിരീകരിച്ചു. ${amt} രൂപ ലഭിച്ചു.`;
        case 'AMOUNT_MISMATCH':
          return `മുന്നറിയിപ്പ്. തുകയിൽ വ്യത്യാസമുണ്ട്. ക്ലെയിം ${amt}, ബാങ്കിൽ ${bankAmt ?? 'വേറെ'}.`;
        case 'NOT_FOUND':
          return `സ്ഥിരീകരിച്ചിട്ടില്ല. ഈ ഇടപാട് ബാങ്ക് ഫീഡിൽ ഇല്ല.`;
        case 'DUPLICATE':
          return `മുന്നറിയിപ്പ്. ഈ റഫറൻസ് നേരത്തെ ഉപയോഗിച്ചു.`;
        case 'EXPIRED':
          return `സ്ഥിരീകരിച്ചിട്ടില്ല. ഈ ഇടപാട് അഞ്ച് മിനിറ്റിലധികം പഴയതാണ്.`;
        case 'FAILED_OR_PENDING':
          return claim.bankStatus === 'PENDING'
            ? `പേയ്‌മെന്റ് പെൻഡിംഗ് ആണ്. പണം എത്താതെ സാധനങ്ങൾ നൽകരുത്.`
            : `പേയ്‌മെന്റ് പരാജയപ്പെട്ടു.`;
      }
      break;
    case 'pa':
      switch (claim.outcome) {
        case 'VERIFIED':
          return `ਭੁਗਤਾਨ ਪ੍ਰਮਾਣਿਤ ਹੈ। ${amt} ਰੁਪਏ ਪੱਕੇ ਹੋਏ।`;
        case 'AMOUNT_MISMATCH':
          return `ਸਾਵਧਾਨ। ਰਕਮ ਨਹੀਂ ਮਿਲੀ। ਦਾਅਵਾ ${amt}, ਬੈਂਕ ਵਿੱਚ ${bankAmt ?? 'ਵੱਖਰੀ'}।`;
        case 'NOT_FOUND':
          return `ਪ੍ਰਮਾਣਿਤ ਨਹੀਂ। ਇਹ ਲੈਣ-ਦੇਣ ਬੈਂਕ ਫੀਡ ਵਿੱਚ ਨਹੀਂ ਮਿਲਿਆ।`;
        case 'DUPLICATE':
          return `ਸਾਵਧਾਨ। ਇਹ ਰੈਫਰੈਂਸ ਪਹਿਲਾਂ ਵਰਤਿਆ ਜਾ ਚੁੱਕਾ ਹੈ।`;
        case 'EXPIRED':
          return `ਪ੍ਰਮਾਣਿਤ ਨਹੀਂ। ਇਹ ਲੈਣ-ਦੇਣ ਪੰਜ ਮਿੰਟ ਤੋਂ ਪੁਰਾਣਾ ਹੈ।`;
        case 'FAILED_OR_PENDING':
          return claim.bankStatus === 'PENDING'
            ? `ਭੁਗਤਾਨ ਪੈਂਡਿੰਗ ਹੈ। ਪੈਸੇ ਆਉਣ ਤੱਕ ਸਮਾਨ ਨਾ ਦਿਓ।`
            : `ਭੁਗਤਾਨ ਫੇਲ ਹੋ ਗਿਆ ਹੈ।`;
      }
      break;
    case 'or':
      switch (claim.outcome) {
        case 'VERIFIED':
          return `ପେମେଣ୍ଟ ଯାଞ୍ଚିତ ହୋଇଛି। ${amt} ଟଙ୍କା ନିଶ୍ଚିତ ହେଲା।`;
        case 'AMOUNT_MISMATCH':
          return `ସାବଧାନ। ପରିମାଣ ମେଳ ଖାଉନାହିଁ। ଦାବି ${amt}, ବ୍ୟାଙ୍କରେ ${bankAmt ?? 'ଅଲଗା'}।`;
        case 'NOT_FOUND':
          return `ଯାଞ୍ଚ ହୋଇନାହିଁ। ଏହି କାରବାର ବ୍ୟାଙ୍କ ଫିଡ୍‌ରେ ନାହିଁ।`;
        case 'DUPLICATE':
          return `ସାବଧାନ। ଏହି ରେଫରେନ୍ସ ପୂର୍ବରୁ ବ୍ୟବହୃତ ହୋଇଛି।`;
        case 'EXPIRED':
          return `ଯାଞ୍ଚ ହୋଇନାହିଁ। ଏହି କାରବାର ପାଞ୍ଚ ମିନିଟ୍‌ରୁ ପୁରୁଣା।`;
        case 'FAILED_OR_PENDING':
          return claim.bankStatus === 'PENDING'
            ? `ପେମେଣ୍ଟ ପେଣ୍ଡିଂ ଅଛି। ଟଙ୍କା ନଆସିବା ଯାଏଁ ଜିନିଷ ଦିଅନ୍ତୁ ନାହିଁ।`
            : `ପେମେଣ୍ଟ ବିଫଳ ହୋଇଛି।`;
      }
      break;
    case 'ur':
      switch (claim.outcome) {
        case 'VERIFIED':
          return `ادائیگی تصدیق شدہ ہے۔ ${amt} روپے موصول ہو گئے ہیں۔`;
        case 'AMOUNT_MISMATCH':
          return `خبردار۔ رقم نہیں ملتی۔ دعویٰ ${amt} روپے، بینک میں ${bankAmt ?? 'مختلف'} روپے۔`;
        case 'NOT_FOUND':
          return `تصدیق نہیں ہوئی۔ یہ لین دین بینک فیڈ میں نہیں ملا۔`;
        case 'DUPLICATE':
          return `خبردار۔ یہ ریفرنس پہلے ہی استعمال ہو چکا ہے۔`;
        case 'EXPIRED':
          return `تصدیق نہیں ہوئی۔ یہ لین دین پانچ منٹ سے پرانا ہے۔`;
        case 'FAILED_OR_PENDING':
          return claim.bankStatus === 'PENDING'
            ? `ادائیگی زیر التواء ہے۔ پیسے آنے تک سامان نہ دیں۔`
            : `ادائیگی ناکام ہو گئی ہے۔`;
      }
      break;
    case 'ne':
      switch (claim.outcome) {
        case 'VERIFIED':
          return `भुक्तानी प्रमाणित भयो। ${amt} रुपैयाँ पुष्टि भयो।`;
        case 'AMOUNT_MISMATCH':
          return `सावधान। रकम मिलेन। दाबी ${amt} रुपैयाँ, बैंकमा ${bankAmt ?? 'फरक'} रुपैयाँ।`;
        case 'NOT_FOUND':
          return `प्रमाणित भएन। यो कारोबार बैंक फिडमा फेला परेन।`;
        case 'DUPLICATE':
          return `सावधान। यो रेफरेन्स पहिले नै प्रयोग भइसकेको छ।`;
        case 'EXPIRED':
          return `प्रमाणित भएन। यो कारोबार पाँच मिनेटभन्दा पुरानो छ।`;
        case 'FAILED_OR_PENDING':
          return claim.bankStatus === 'PENDING'
            ? `भुक्तानी बाँकी छ। पैसा नआएसम्म सामान नदिनुहोस्।`
            : `भुक्तानी असफल भयो।`;
      }
      break;
    default:
      break;
  }

  switch (claim.outcome) {
    case 'VERIFIED':
      return `Payment verified. ${amt} rupees confirmed in the bank feed.`;
    case 'AMOUNT_MISMATCH':
      return `Warning. Amount mismatch. Claimed ${amt} rupees, but the bank feed shows ${bankAmt ?? 'a different amount'} rupees.`;
    case 'NOT_FOUND':
      return `Not verified. Transaction not found in the bank feed. Do not accept the screenshot.`;
    case 'DUPLICATE':
      return `Warning. Duplicate reference. This transaction was already used for an earlier order.`;
    case 'EXPIRED':
      return `Not verified. This transaction is outside the five minute matching window.`;
    case 'FAILED_OR_PENDING':
      return claim.bankStatus === 'PENDING'
        ? `Not verified. Payment is still pending in the bank feed. Wait before handing over goods.`
        : `Not verified. Payment failed. No money was credited.`;
  }
}

export function stopVoiceVerdict(): void {
  if (!isSpeechSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore speech synthesis errors
  }
}

export function speakPlainText(text: string, lang: VoiceLang): boolean {
  if (!isSpeechSupported()) return false;
  try {
    window.speechSynthesis.cancel();
    const locale = resolveLocale(lang);
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = locale;
    utterance.rate = 0.96;
    utterance.pitch = 1;
    const voices = window.speechSynthesis.getVoices();
    const exactMatch = voices.find((v) => v.lang.toLowerCase() === locale.toLowerCase());
    const prefixMatch = voices.find((v) =>
      v.lang.toLowerCase().startsWith(locale.slice(0, 2).toLowerCase()),
    );
    if (exactMatch) {
      utterance.voice = exactMatch;
    } else if (prefixMatch) {
      utterance.voice = prefixMatch;
    }
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

export function speakVerdict(claim: PaymentClaim, lang: VoiceLang): boolean {
  return speakPlainText(buildVerdictSpeechText(claim, lang), lang);
}
