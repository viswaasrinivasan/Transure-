export type AppLang =
  | 'en'
  | 'hi'
  | 'ta'
  | 'te'
  | 'mr'
  | 'bn'
  | 'gu'
  | 'kn'
  | 'ml'
  | 'pa'
  | 'or'
  | 'as'
  | 'ur'
  | 'mai'
  | 'kok'
  | 'mni'
  | 'ne';

export interface LanguageOption {
  code: AppLang;
  name: string;
  nativeName: string;
  dir: 'ltr' | 'rtl';
  voiceLocale: string;
}

export const LANGUAGES: LanguageOption[] = [
  { code: 'en', name: 'English', nativeName: 'English', dir: 'ltr', voiceLocale: 'en-IN' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', dir: 'ltr', voiceLocale: 'hi-IN' },
  { code: 'ta', name: 'Tamil', nativeName: 'தமிழ்', dir: 'ltr', voiceLocale: 'ta-IN' },
  { code: 'te', name: 'Telugu', nativeName: 'తెలుగు', dir: 'ltr', voiceLocale: 'te-IN' },
  { code: 'mr', name: 'Marathi', nativeName: 'मराठी', dir: 'ltr', voiceLocale: 'mr-IN' },
  { code: 'bn', name: 'Bengali', nativeName: 'বাংলা', dir: 'ltr', voiceLocale: 'bn-IN' },
  { code: 'gu', name: 'Gujarati', nativeName: 'ગુજરાતી', dir: 'ltr', voiceLocale: 'gu-IN' },
  { code: 'kn', name: 'Kannada', nativeName: 'ಕನ್ನಡ', dir: 'ltr', voiceLocale: 'kn-IN' },
  { code: 'ml', name: 'Malayalam', nativeName: 'മലയാളം', dir: 'ltr', voiceLocale: 'ml-IN' },
  { code: 'pa', name: 'Punjabi', nativeName: 'ਪੰਜਾਬੀ', dir: 'ltr', voiceLocale: 'pa-IN' },
  { code: 'or', name: 'Odia', nativeName: 'ଓଡ଼ିଆ', dir: 'ltr', voiceLocale: 'or-IN' },
  { code: 'as', name: 'Assamese', nativeName: 'অসমীয়া', dir: 'ltr', voiceLocale: 'as-IN' },
  { code: 'ur', name: 'Urdu', nativeName: 'اردو', dir: 'rtl', voiceLocale: 'ur-IN' },
  { code: 'mai', name: 'Maithili', nativeName: 'मैथिली', dir: 'ltr', voiceLocale: 'hi-IN' },
  { code: 'kok', name: 'Konkani', nativeName: 'कोंकणी', dir: 'ltr', voiceLocale: 'mr-IN' },
  { code: 'mni', name: 'Manipuri', nativeName: 'মৈতৈলোন্', dir: 'ltr', voiceLocale: 'bn-IN' },
  { code: 'ne', name: 'Nepali', nativeName: 'नेपाली', dir: 'ltr', voiceLocale: 'ne-NP' },
];

export interface Translations {
  tagline: string;
  nav: {
    dashboard: string;
    verify: string;
    sources: string;
    history: string;
    demo: string;
    homeShort: string;
    verifyShort: string;
    sourcesShort: string;
    historyShort: string;
    demoShort: string;
  };
  common: {
    verifyPayment: string;
    dynamicQr: string;
    demoMode: string;
    cancel: string;
    confirm: string;
    close: string;
    done: string;
    retry: string;
    copy: string;
    copied: string;
    view: string;
    receipt: string;
    use: string;
    used: string;
    unused: string;
    verifyAction: string;
    clear: string;
    optional: string;
    loading: string;
    noData: string;
    language: string;
    selectLanguage: string;
    searchLanguage: string;
    active: string;
    paused: string;
  };
  header: {
    soundboxOn: string;
    soundboxOff: string;
    onShort: string;
    offShort: string;
    offlineBanner: string;
    pausedBanner: string;
    manageSources: string;
    resetTestData: string;
    resetPrompt: string;
    resetting: string;
    footerWarning: string;
  };
  sourceNames: {
    GMAIL_ALERT: string;
    CSV_STATEMENT: string;
    SMS_INGEST: string;
    GATEWAY_WEBHOOK: string;
    SIMULATED: string;
    GMAIL_SHORT: string;
    CSV_SHORT: string;
    SMS_SHORT: string;
    QR_SHORT: string;
    SIM_SHORT: string;
  };
  outcomes: {
    VERIFIED: string;
    AMOUNT_MISMATCH: string;
    NOT_FOUND: string;
    EXPIRED: string;
    DUPLICATE: string;
    FAILED_OR_PENDING: string;
    PENDING_NOT_VERIFIED: string;
    FAILED_NOT_VERIFIED: string;
    shortVerified: string;
    shortMismatch: string;
    shortNotFound: string;
    shortExpired: string;
    shortDuplicate: string;
    shortPending: string;
    shortFailed: string;
    shortPendingOrFailed: string;
  };
  dashboard: {
    feedsLabel: string;
    liveMatch: string;
    heroDesc: string;
    sourcesTitle: string;
    manageAll: string;
    gmailAlerts: string;
    gmailNote: string;
    bankCsv: string;
    csvNote: string;
    phoneSms: string;
    smsNote: string;
    dynamicQr: string;
    qrNote: string;
    simulator: string;
    simNote: string;
    totalVerifiedValue: string;
    todaySalesSuffix: string;
    verifiedSuffix: string;
    unverifiedBlocked: string;
    notMatchedSuffix: string;
    duplicatesPrevented: string;
    reuseBlockedSuffix: string;
    noBankMatch: string;
    uniqueRefsLocked: string;
    claimedVsVerified: string;
    claimedVsVerifiedDesc: string;
    totalVerified: string;
    percentMatched: string;
    claimedPrefix: string;
    totalClaimed: string;
    unverifiedGap: string;
    verifiedToday: string;
    salesWord: string;
    totalRecordsSuffix: string;
    openSources: string;
    blockedReasons: string;
    blockedReasonsDesc: string;
    inspectUnverified: string;
    recentActivity: string;
    viewFullHistory: string;
    noClaimsYet: string;
    verifyFirst: string;
    colRef: string;
    colOrder: string;
    colClaimed: string;
    colFeedAmount: string;
    colResult: string;
    colTime: string;
    colReceipt: string;
    noOrderNote: string;
  };
  verify: {
    title: string;
    desc: string;
    voiceOn: string;
    voiceOff: string;
    manualEntry: string;
    scanScreenshot: string;
    scanTitle: string;
    scanDesc: string;
    openCamera: string;
    uploadScreenshot: string;
    clearImage: string;
    captureExtract: string;
    cancelCamera: string;
    analyzing: string;
    prefilledNote: string;
    amountLabel: string;
    refLabel: string;
    customerLabel: string;
    customerPlaceholder: string;
    timeLabel: string;
    setNow: string;
    verifyingBtn: string;
    clearForm: string;
    rulesTitle: string;
    rule1: string;
    rule2: string;
    rule3: string;
    rule4: string;
    rule5: string;
    recentUnusedTitle: string;
    recentUnusedDesc: string;
    allUsed: string;
  };
  sources: {
    title: string;
    desc: string;
    statusLabel: string;
    pauseFeed: string;
    restoreFeed: string;
    tabAll: string;
    tabGmail: string;
    tabCsv: string;
    tabSms: string;
    tabQr: string;
    tabSimulator: string;
    recordsSummary: string;
    newestFirst: string;
    emptyFeed: string;
    emptyFeedHint: string;
    markSuccess: string;
    failAction: string;
    colSource: string;
    colStatus: string;
    colSender: string;
    colState: string;
    colActions: string;
    gmailTitle: string;
    gmailDesc: string;
    gmailConnectTitle: string;
    gmailConnectDesc: string;
    signInGoogle: string;
    signingIn: string;
    syncGmail: string;
    syncing: string;
    reauthGmail: string;
    signOut: string;
    emailsScanned: string;
    alertsParsed: string;
    addedToFeed: string;
    alreadySynced: string;
    csvTitle: string;
    csvDesc: string;
    chooseCsv: string;
    importingCsv: string;
    downloadSample: string;
    rowsScanned: string;
    creditsAdded: string;
    debitsSkipped: string;
    dupesSkipped: string;
    csvNote: string;
    smsTitle: string;
    smsDesc: string;
    smsSenderLabel: string;
    smsBodyLabel: string;
    loadExampleSms: string;
    parseSmsBtn: string;
    parsingSms: string;
    smsForwarderTitle: string;
    smsForwarderDesc: string;
    webhookStatus: string;
    endpointUrl: string;
    qrTitle: string;
    qrDesc: string;
    orderAmountLabel: string;
    merchantVpaLabel: string;
    shopNameLabel: string;
    orderNoteLabel: string;
    createQrBtn: string;
    generatingQr: string;
    gatewayStatusTitle: string;
    sandboxMarkPaid: string;
    markingPaid: string;
    verifyPaidOrder: string;
    copyRef: string;
    copiedRef: string;
    qrEmpty: string;
    recentQrOrders: string;
    simTitle: string;
    simDesc: string;
    ageMinutes: string;
    customUtr: string;
    autoGenerated: string;
    randomPlaceholder: string;
    successfulPayment: string;
    pendingPayment: string;
    failedPayment: string;
    randomAmount: string;
    duplicateTest: string;
  };
  history: {
    title: string;
    desc: string;
    exportCsv: string;
    filterAll: string;
    filterVerified: string;
    filterUnverified: string;
    filterNotFound: string;
    filterDuplicate: string;
    filterMismatch: string;
    filterExpired: string;
    filterPendingFailed: string;
    showingCount: string;
    searchPlaceholder: string;
    noMatches: string;
    clearFilters: string;
    colReason: string;
  };
  demo: {
    title: string;
    desc: string;
    runAll: string;
    runningAll: string;
    completedCount: string;
    matchedExpected: string;
    expectedPrefix: string;
    actualPrefix: string;
    runScenario: string;
    runAgain: string;
    running: string;
    concurrencyTitle: string;
    concurrencyDesc: string;
    runConcurrency: string;
    testing: string;
    concurrencyPassed: string;
    concurrencyUnexpected: string;
    s1Title: string;
    s1Desc: string;
    s2Title: string;
    s2Desc: string;
    s3Title: string;
    s3Desc: string;
    s4Title: string;
    s4Desc: string;
    s5Title: string;
    s5Desc: string;
    s6Title: string;
    s6Desc: string;
    s7Title: string;
    s7Desc: string;
  };
  outcome: {
    refUtr: string;
    claimedAmount: string;
    bankFeedAmount: string;
    bankFeedStatus: string;
    noRecord: string;
    notFound: string;
    originalUse: string;
    speakVerdict: string;
    autoVoiceOn: string;
    autoVoiceOff: string;
    viewPrintReceipt: string;
    voiceUnsupported: string;
  };
  receipt: {
    title: string;
    amountVerifiedVia: string;
    refUtr: string;
    verifiedBySource: string;
    feedTxId: string;
    sender: string;
    customerOrder: string;
    notSpecified: string;
    claimedTime: string;
    verifiedTime: string;
    status: string;
    notice: string;
    download: string;
    print: string;
  };
  scanner: {
    consistentTitle: string;
    consistentSub: string;
    suspiciousTitle: string;
    suspiciousSub: string;
    notPaymentTitle: string;
    notPaymentSub: string;
    extractedTitle: string;
    checksTitle: string;
    crossCheckTitle: string;
    speakAnalysis: string;
    checkAgainstFeed: string;
  };
  pwa: {
    installApp: string;
    installShort: string;
    iosTitle: string;
    iosStep1: string;
    iosStep2: string;
    iosStep3: string;
  };
  soundbox: {
    enabledMsg: string;
    receivedSingle: string;
    receivedMultiple: string;
  };
}
