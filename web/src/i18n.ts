export type Lang = "en" | "hi";

export type CopyDict = {
  eyebrow: string;
  tagline: string;
  travelDate: string;
  travelDateNote: string;
  planConnection: string;
  editRoute: string;
  hideRoute: string;
  replayDisclosure: string;
  travellerPlatform: string;
  heavyLuggage: string;
  elderlyOrKids: string;
  overrideLabel: string;
  overridePlaceholder: string;
  overrideHint: string;
  platformHint: string;
  arrival: string;
  departure: string;
  unknown: string;
  dataFeed: string;
  fogReplay: string;
  liveRailCore: string;
  replayScenario: string;
  scenarioBuildup: string;
  scenarioRecovery: string;
  scenarioCancellation: string;
  scenarioHintBuildup: string;
  scenarioHintRecovery: string;
  scenarioHintCancellation: string;
  replaySpeed: string;
  telegramReadyHint: string;
  telegramDisabledHint: string;
  startMonitoring: string;
  starting: string;
  evaluateNow: string;
  evaluatingBtn: string;
  replayReset: string;
  stop: string;
  switched: string;
  currentBuffer: string;
  freshnessRange: string;
  connectionUnavailable: string;
  requiredTransfer: string;
  manualSuffix: string;
  hysteresis: string;
  hysteresisPendingNote: string;
  bufferDisclaimer: string;
  stationDisclaimer: string;
  showCalc: string;
  leg1Delay: string;
  leg2Delay: string;
  cancelled: string;
  reportAgePrefix: string;
  reportAgeSuffix: string;
  overlapTitle: string;
  transferWalk: string;
  uncertainty: string;
  snapshotTitle: string;
  latest: string;
  backupsTitle: string;
  backupsDesc: string;
  spare: string;
  short: string;
  switchBtn: string;
  alertLog: string;
  privateTripNote: string;
  whatIfTitle: string;
  whatIfBadge: string;
  whatIfNote: string;
  whatIfLeg1: string;
  whatIfLeg2: string;
  whatIfAge: string;
  whatIfTransfer: string;
  whatIfCancel: string;
  whatIfCancelled: string;
  whatIfGap: string;
  whatIfStaleness: string;
  awsTitle: string;
  awsRequestPath: string;
  awsMonitoringPath: string;
  awsRegion: string;
  awsLatency: string;
  awsAuth: string;
  awsValidation: string;
  awsLive: string;
  awsTelegram: string;
  awsReplayTrains: string;
  awsSnapshots: string;
  awsNote: string;
  enabled: string;
  disabled: string;
  unavailable: string;
};

export const COPY: Record<Lang, CopyDict> = {
  en: {
    eyebrow: "Winter travel · decision support",
    tagline:
      "See how delays change your transfer buffer, then compare timetable-based alternatives.",
    travelDate: "Travel date",
    travelDateNote:
      "Train operating days are not verified; confirm both services for your date. Overnight legs show +1d.",
    planConnection: "Plan your connection",
    editRoute: "Edit trains & times",
    hideRoute: "Hide route editor",
    replayDisclosure:
      "Fog Replay is a deterministic synthetic scenario; it does not represent live or historical train delays.",
    travellerPlatform: "Traveller & platform",
    heavyLuggage: "Heavy luggage (+4 min)",
    elderlyOrKids: "Elderly or kids (+6 min)",
    overrideLabel: "Confirmed base transfer time (optional)",
    overridePlaceholder: "Use station/platform default",
    overrideHint:
      "Enter only if you know the station route; luggage and mobility add-ons still apply.",
    platformHint: "Platform details (only used when both are confirmed)",
    arrival: "Arrival",
    departure: "Departure",
    unknown: "Unknown",
    dataFeed: "Data feed",
    fogReplay: "Fog Replay",
    liveRailCore: "Live RailCore",
    replayScenario: "Replay scenario",
    scenarioBuildup: "Fog buildup",
    scenarioRecovery: "Fog clears (recovery)",
    scenarioCancellation: "Sudden cancellation",
    scenarioHintBuildup:
      "Starts on time, then delays climb to show WATCH → AT_RISK → MISSED.",
    scenarioHintRecovery:
      "Starts in heavy fog, then clears to show AT_RISK → WATCH → SAFE recovery.",
    scenarioHintCancellation:
      "Starts on time, then Leg 1 cancels with stale telemetry to verify immediate MISSED.",
    replaySpeed: "Replay speed",
    telegramReadyHint:
      "After starting, use the private one-tap link to connect Telegram.",
    telegramDisabledHint:
      "Telegram alerts are disabled until bot credentials are stored securely.",
    startMonitoring: "Start monitoring",
    starting: "Starting...",
    evaluateNow: "Evaluate now",
    evaluatingBtn: "Evaluating...",
    replayReset: "Replay reset",
    stop: "Stop",
    switched: "Switched",
    currentBuffer: "Current modeled buffer",
    freshnessRange: "Freshness-based range",
    connectionUnavailable: "Connection unavailable: a train was cancelled.",
    requiredTransfer: "Required transfer time",
    manualSuffix: "(manual base + traveller needs)",
    hysteresis: "Hysteresis",
    hysteresisPendingNote:
      "The displayed state is the last confirmed one; a more severe state is awaiting another evaluation.",
    bufferDisclaimer:
      "This is a scenario-based buffer estimate, not a probability. The range combines the most pessimistic and optimistic freshness bounds; it is not calibrated against historical outcomes.",
    stationDisclaimer:
      "Station defaults are planning assumptions, not measured platform routes. Use a manual override only when you have a confirmed route.",
    showCalc: "Show buffer calculation",
    leg1Delay: "Leg 1",
    leg2Delay: "Leg 2",
    cancelled: "CANCELLED",
    reportAgePrefix: "Report",
    reportAgeSuffix: "min ago",
    overlapTitle: "Connection overlap timeline",
    transferWalk: "Transfer walk",
    uncertainty: "Uncertainty",
    snapshotTitle: "DynamoDB transfer-buffer history",
    latest: "Latest",
    backupsTitle: "Schedule-based backup trains from",
    backupsDesc:
      "Ordered by the earliest timetable option that meets the modeled transfer requirement. No live delay or service-day verification is available for backup trains; a negative margin is too tight under this estimate.",
    spare: "spare",
    short: "short",
    switchBtn: "Switch",
    alertLog: "Alert log",
    privateTripNote:
      "Private trip: refresh works in this browser. Clearing site data removes access.",
    whatIfTitle: "Interactive sensitivity explorer",
    whatIfBadge: "Local simulation",
    whatIfNote:
      "Uses the same formula as the backend risk engine without altering any stored trip. Move the staleness slider to see how old reports widen the buffer range.",
    whatIfLeg1: "Leg 1 delay",
    whatIfLeg2: "Leg 2 delay",
    whatIfAge: "Report age (both legs)",
    whatIfTransfer: "Required transfer",
    whatIfCancel: "Simulate Leg 1 cancelled",
    whatIfCancelled: "Cancelled",
    whatIfGap: "Scheduled gap",
    whatIfStaleness: "Freshness spread",
    awsTitle: "How AWS evaluates this trip",
    awsRequestPath: "Trip request",
    awsMonitoringPath: "Scheduled monitoring and alerts",
    awsRegion: "Region",
    awsLatency: "Last API call",
    awsAuth: "Trip token auth",
    awsValidation: "Data validation",
    awsLive: "Live RailCore",
    awsTelegram: "Telegram",
    awsReplayTrains: "Replay trains",
    awsSnapshots: "Stored SNAP#",
    awsNote:
      "Live metadata read from GET /health. No secrets or account IDs are exposed in the browser.",
    enabled: "enabled",
    disabled: "disabled",
    unavailable: "unavailable",
  },
  hi: {
    eyebrow: "सर्दी की यात्रा · निर्णय सहायता",
    tagline:
      "देखें कि ट्रेन की देरी आपके ट्रांसफर समय को कैसे प्रभावित करती है, और समय-सारणी आधारित विकल्पों की तुलना करें।",
    travelDate: "यात्रा की तारीख",
    travelDateNote:
      "ट्रेन चलने के दिन सत्यापित नहीं हैं; कृपया अपनी तारीख के लिए दोनों सेवाएं जांचें। अगले दिन की ट्रेन +1d दिखाती है।",
    planConnection: "अपना कनेक्शन चुनें",
    editRoute: "ट्रेन और समय बदलें",
    hideRoute: "रूट संपादक छिपाएं",
    replayDisclosure:
      "फ़ॉग रीप्ले एक नियंत्रित सिंथेटिक डेमो है; यह लाइव या ऐतिहासिक ट्रेन देरी नहीं है।",
    travellerPlatform: "यात्री और प्लेटफ़ॉर्म",
    heavyLuggage: "भारी सामान (+4 मिनट)",
    elderlyOrKids: "बुज़ुर्ग या बच्चे (+6 मिनट)",
    overrideLabel: "पुष्ट किया गया मूल ट्रांसफर समय (वैकल्पिक)",
    overridePlaceholder: "स्टेशन/प्लेटफ़ॉर्म डिफ़ॉल्ट उपयोग करें",
    overrideHint:
      "केवल तभी भरें जब आपको स्टेशन का वास्तविक रास्ता पता हो; सामान और सहायता मिनट फिर भी जुड़ेंगे।",
    platformHint: "प्लेटफ़ॉर्म विवरण (केवल दोनों ज्ञात होने पर लागू)",
    arrival: "आगमन",
    departure: "प्रस्थान",
    unknown: "अज्ञात",
    dataFeed: "डेटा स्रोत",
    fogReplay: "फ़ॉग रीप्ले",
    liveRailCore: "लाइव रेलकोर",
    replayScenario: "रीप्ले परिदृश्य",
    scenarioBuildup: "कोहरा बढ़ना",
    scenarioRecovery: "कोहरा छँटना (सुधार)",
    scenarioCancellation: "अचानक रद्द होना",
    scenarioHintBuildup:
      "समय पर शुरू होकर देरी बढ़ती है: WATCH → AT_RISK → MISSED।",
    scenarioHintRecovery:
      "घने कोहरे से शुरू होकर सुधार होता है: AT_RISK → WATCH → SAFE।",
    scenarioHintCancellation:
      "समय पर शुरू होकर पहली ट्रेन रद्द होती है (पुरानी रिपोर्ट के बावजूद तुरंत MISSED)।",
    replaySpeed: "रीप्ले गति",
    telegramReadyHint:
      "शुरू करने के बाद, निजी वन-टैप लिंक से Telegram जोड़ें।",
    telegramDisabledHint:
      "बॉट क्रेडेंशियल सुरक्षित रूप से स्टोर होने तक Telegram अलर्ट बंद हैं।",
    startMonitoring: "निगरानी शुरू करें",
    starting: "शुरू हो रहा है...",
    evaluateNow: "अभी जांचें",
    evaluatingBtn: "जांच जारी...",
    replayReset: "रीप्ले रीसेट",
    stop: "रोकें",
    switched: "बदली गई",
    currentBuffer: "वर्तमान अनुमानित बफर",
    freshnessRange: "रिपोर्ट ताज़गी सीमा",
    connectionUnavailable: "कनेक्शन उपलब्ध नहीं: एक ट्रेन रद्द हो गई है।",
    requiredTransfer: "आवश्यक ट्रांसफर समय",
    manualSuffix: "(मैन्युअल समय + यात्री आवश्यकता)",
    hysteresis: "हिस्टैरिसीस",
    hysteresisPendingNote:
      "दिख रही स्थिति पिछली पुष्ट स्थिति है; नई गंभीर स्थिति के लिए दूसरी पुष्टि की प्रतीक्षा है।",
    bufferDisclaimer:
      "यह एक परिदृश्य-आधारित बफर अनुमान है, कोई प्रायिकता नहीं। यह सीमा रिपोर्ट की ताज़गी पर आधारित है और ऐतिहासिक परिणामों से कैलिब्रेट नहीं है।",
    stationDisclaimer:
      "स्टेशन के डिफ़ॉल्ट मिनट योजना के अनुमान हैं, मापे गए रास्ते नहीं। पुष्टि होने पर ही मैन्युअल समय दर्ज करें।",
    showCalc: "बफर गणना देखें",
    leg1Delay: "ट्रेन 1",
    leg2Delay: "ट्रेन 2",
    cancelled: "रद्द",
    reportAgePrefix: "रिपोर्ट",
    reportAgeSuffix: "मिनट पुरानी",
    overlapTitle: "कनेक्शन ओवरलैप समय-रेखा",
    transferWalk: "ट्रांसफर चाल",
    uncertainty: "अनिश्चितता",
    snapshotTitle: "DynamoDB ट्रांसफर-बफर इतिहास",
    latest: "नवीनतम",
    backupsTitle: "समय-सारणी आधारित वैकल्पिक ट्रेनें:",
    backupsDesc:
      "आवश्यक ट्रांसफर समय पूरा करने वाली सबसे पहली ट्रेन पहले दिखाई जाती है। वैकल्पिक ट्रेनों की लाइव देरी या संचालन दिन सत्यापित नहीं हैं; नेगेटिव मार्जिन में स्विच बंद रहता है।",
    spare: "अतिरिक्त",
    short: "कम",
    switchBtn: "बदलें",
    alertLog: "अलर्ट लॉग",
    privateTripNote:
      "निजी यात्रा: रीफ़्रेश इसी ब्राउज़र में काम करता है। साइट डेटा साफ़ करने पर पहुँच हट जाएगी।",
    whatIfTitle: "इंटरैक्टिव संवेदनशीलता परीक्षक (What-if)",
    whatIfBadge: "लोकल सिमुलेशन",
    whatIfNote:
      "बैकएंड इंजन के समान सूत्र का उपयोग करता है और किसी सेव की गई यात्रा को नहीं बदलता। पुरानी रिपोर्ट की सीमा देखने के लिए स्लाइडर घुमाएँ।",
    whatIfLeg1: "ट्रेन 1 की देरी",
    whatIfLeg2: "ट्रेन 2 की देरी",
    whatIfAge: "रिपोर्ट आयु (दोनों ट्रेन)",
    whatIfTransfer: "आवश्यक ट्रांसफर समय",
    whatIfCancel: "ट्रेन 1 रद्द मानें",
    whatIfCancelled: "रद्द",
    whatIfGap: "निर्धारित अंतराल",
    whatIfStaleness: "ताज़गी फैलाव",
    awsTitle: "AWS इस यात्रा की जांच कैसे करता है",
    awsRequestPath: "यात्रा अनुरोध",
    awsMonitoringPath: "निर्धारित निगरानी और अलर्ट",
    awsRegion: "क्षेत्र (Region)",
    awsLatency: "पिछली API कॉल",
    awsAuth: "ट्रिप टोकन प्रमाणीकरण",
    awsValidation: "डेटा सत्यापन",
    awsLive: "लाइव रेलकोर",
    awsTelegram: "Telegram",
    awsReplayTrains: "रीप्ले ट्रेनें",
    awsSnapshots: "सेव किए SNAP#",
    awsNote:
      "GET /health से सीधा मेटाडेटा। ब्राउज़र में कोई सीक्रेट या अकाउंट ID नहीं दिखती।",
    enabled: "चालू",
    disabled: "बंद",
    unavailable: "अनुपलब्ध",
  },
};
