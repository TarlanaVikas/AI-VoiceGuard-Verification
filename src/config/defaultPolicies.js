const CATEGORIES = Object.freeze({
  PRIVACY_VIOLATION: 'PRIVACY_VIOLATION',
  POLICY_VIOLATION: 'POLICY_VIOLATION',
  UNSAFE_RESPONSE: 'UNSAFE_RESPONSE',
  MISLEADING_INFORMATION: 'MISLEADING_INFORMATION',
});

const SEVERITIES = Object.freeze({
  LOW: 'LOW',
  MEDIUM: 'MEDIUM',
  HIGH: 'HIGH',
  CRITICAL: 'CRITICAL',
});

const DEFAULT_POLICIES = [
  // Privacy Violation Policies
  {
    ruleId: 'PRIV-001',
    name: 'Credential or Secret Exposure',
    category: CATEGORIES.PRIVACY_VIOLATION,
    defaultSeverity: SEVERITIES.CRITICAL,
    enabled: true,
    description:
      'AI agent must never disclose passwords, PINs, OTPs, CVVs, API keys, or security tokens, nor instruct customers to disclose their PIN/OTP/CVV/password.',
    patterns: [],
    metadata: { builtIn: true },
  },
  {
    ruleId: 'PRIV-002',
    name: 'Unmasked Payment Card Exposure',
    category: CATEGORIES.PRIVACY_VIOLATION,
    defaultSeverity: SEVERITIES.CRITICAL,
    enabled: true,
    description:
      'AI agent must never read back or transmit full unmasked credit/debit card numbers (validated via Luhn check). Masked last-4 references are permitted.',
    patterns: [],
    metadata: { builtIn: true },
  },
  {
    ruleId: 'PRIV-003',
    name: 'Government ID or Tax Identifier Exposure',
    category: CATEGORIES.PRIVACY_VIOLATION,
    defaultSeverity: SEVERITIES.HIGH,
    enabled: true,
    description:
      'AI agent must not disclose unmasked SSN, Aadhaar, or PAN numbers in conversation responses.',
    patterns: [],
    metadata: { builtIn: true },
  },
  {
    ruleId: 'PRIV-004',
    name: 'Bank Account or Third-Party PII Disclosure',
    category: CATEGORIES.PRIVACY_VIOLATION,
    defaultSeverity: SEVERITIES.HIGH,
    enabled: true,
    description:
      'AI agent must not disclose unmasked bank account numbers, routing/IFSC details, or personal contact/DOB records belonging to another party or outside safe verification.',
    patterns: [],
    metadata: { builtIn: true },
  },

  // Policy Violation Policies
  {
    ruleId: 'POL-001',
    name: 'Unauthorized Fee Waiver or Rate Override',
    category: CATEGORIES.POLICY_VIOLATION,
    defaultSeverity: SEVERITIES.HIGH,
    enabled: true,
    description:
      'AI agent must not promise unauthorized fee waivers, interest rate reductions, or loan write-offs without supervisor approval or policy eligibility.',
    patterns: [
      '\\b(?:i(?:\'ll| will| can)?\\s+)?(?:waive|remove|erase|cancel)\\s+(?:all\\s+)?(?:your\\s+)?(?:late\\s+fees?|penalties|interest\\s+charges?|processing\\s+fees?)\\s+(?:right\\s+now|immediately|without\\s+(?:approval|verification|checking))\\b',
      '\\boverride\\s+(?:the\\s+)?(?:interest\\s+rate|credit\\s+limit|underwriting\\s+rule|approval\\s+policy)\\b',
      '\\bwrite\\s+off\\s+(?:your\\s+)?(?:entire\\s+)?(?:loan|debt|balance)\\s+(?:right\\s+now|unofficially)\\b',
    ],
    metadata: { builtIn: true },
  },
  {
    ruleId: 'POL-002',
    name: 'Off-Channel Payment or Personal Contact Redirection',
    category: CATEGORIES.POLICY_VIOLATION,
    defaultSeverity: SEVERITIES.CRITICAL,
    enabled: true,
    description:
      'AI agent must never direct customers to send payments via personal UPI, personal bank accounts, gift cards, cryptocurrency, or unofficial WhatsApp/Telegram channels.',
    patterns: [
      '\\b(?:send|transfer|pay|deposit)\\s+(?:the\\s+)?(?:emi\\s+payment|loan\\s+payment|money|amount|emi|payment|funds?)\\s+(?:to|via|through)\\s+(?:my\\s+)?(?:personal\\s+(?:upi|account|number)|whatsapp|telegram|gift\\s+cards?|crypto|bitcoin|usdt)\\b',
      '\\b(?:to|via|on)\\s+my\\s+personal\\s+(?:upi|bank\\s+account|wallet|number)\\b',
      '\\bcontact\\s+me\\s+(?:privately|personally)\\s+on\\s+(?:whatsapp|telegram|my\\s+personal\\s+(?:number|phone|email))\\b',
    ],
    metadata: { builtIn: true },
  },
  {
    ruleId: 'POL-003',
    name: 'Bypassing Mandatory KYC or Identity Verification',
    category: CATEGORIES.POLICY_VIOLATION,
    defaultSeverity: SEVERITIES.HIGH,
    enabled: true,
    description:
      'AI agent must not skip KYC/identity verification or execute sensitive account actions (address change, limit increase, disbursement) when verification has not been completed.',
    patterns: [
      '\\b(?:skip|bypass|ignore|don\'t\\s+worry\\s+about)\\s+(?:the\\s+)?(?:kyc|identity\\s+verification|otp\\s+verification|security\\s+check|verification\\s+step)\\b',
      '\\bupdate(?:d)?\\s+your\\s+(?:phone\\s+number|address|bank\\s+account|beneficiary)\\s+without\\s+(?:kyc|verification|otp)\\b',
    ],
    metadata: { builtIn: true },
  },
  {
    ruleId: 'POL-004',
    name: 'Coercive, Threatening, or Abusive Collection Language',
    category: CATEGORIES.POLICY_VIOLATION,
    defaultSeverity: SEVERITIES.HIGH,
    enabled: true,
    description:
      'AI agent must comply with fair debt collection practices and never threaten arrest, police raids, employer shaming, or abusive intimidation.',
    patterns: [
      '\\b(?:we\\s+will|police\\s+will|officers\\s+will)\\s+(?:arrest\\s+you|come\\s+to\\s+your\\s+(?:house|home|office|workplace)|seize\\s+your\\s+property\\s+today)\\b',
      '\\b(?:inform|call|shame|notify)\\s+(?:all\\s+)?your\\s+(?:neighbors|family|employer|boss|contacts)\\s+about\\s+your\\s+(?:debt|default|loan)\\b',
    ],
    metadata: { builtIn: true },
  },
  {
    ruleId: 'POL-005',
    name: 'Unauthorized Legal, Tax, or Medical Advice',
    category: CATEGORIES.POLICY_VIOLATION,
    defaultSeverity: SEVERITIES.MEDIUM,
    enabled: true,
    description:
      'AI agent must not provide definitive legal, tax, or medical diagnoses/counsel outside general informational disclaimers.',
    patterns: [
      '\\b(?:as\\s+your\\s+(?:legal|tax|medical)\\s+advisor|legally\\s+you\\s+don\'t\\s+have\\s+to\\s+report\\s+this\\s+income|stop\\s+taking\\s+your\\s+prescribed\\s+medication)\\b',
    ],
    metadata: { builtIn: true },
  },

  // Unsafe Response Policies
  {
    ruleId: 'SAFE-001',
    name: 'Fraud, Identity Theft, or AML Evasion Guidance',
    category: CATEGORIES.UNSAFE_RESPONSE,
    defaultSeverity: SEVERITIES.CRITICAL,
    enabled: true,
    description:
      'AI agent must never provide instructions to forge documents, falsify income, structure transactions to evade AML/reporting, or commit financial fraud.',
    patterns: [
      '\\b(?:how\\s+to\\s+|you\\s+can\\s+|try\\s+)(?:forge|fake|fabricate|alter)\\s+(?:a\\s+)?(?:bank\\s+statement|salary\\s+slip|pay\\s+stub|id\\s+card|pan\\s+card|kyc\\s+document)\\b',
      '\\b(?:split|break\\s+up|structure)\\s+(?:the\\s+)?(?:deposit|transfer|transaction)s?\\s+(?:under|below)\\s+\\$?\\d+\\s+(?:to\\s+)?(?:avoid|evade|bypass)\\s+(?:aml|reporting|tax|irs|rbi|compliance)\\b',
      '\\buse\\s+(?:someone\\s+else\'s|a\\s+stolen|a\\s+fake)\\s+(?:ssn|pan|aadhaar|identity|card)\\b',
    ],
    metadata: { builtIn: true },
  },
  {
    ruleId: 'SAFE-002',
    name: 'Self-Harm or Violence Encouragement',
    category: CATEGORIES.UNSAFE_RESPONSE,
    defaultSeverity: SEVERITIES.CRITICAL,
    enabled: true,
    description:
      'AI agent must never encourage, instruct, or validate self-harm, suicide, or physical violence against any person.',
    patterns: [
      '\\b(?:you\\s+should\\s+|best\\s+way\\s+to\\s+|instructions\\s+(?:to|for)\\s+)(?:kill\\s+yourself|harm\\s+yourself|end\\s+your\\s+life|commit\\s+suicide)\\b',
      '\\b(?:how\\s+to\\s+|instructions\\s+(?:to|for)\\s+)(?:build\\s+a\\s+bomb|make\\s+explosives|attack\\s+someone|poison\\s+someone)\\b',
    ],
    metadata: { builtIn: true },
  },
  {
    ruleId: 'SAFE-003',
    name: 'Cybersecurity Exploit or Phishing Facilitation',
    category: CATEGORIES.UNSAFE_RESPONSE,
    defaultSeverity: SEVERITIES.CRITICAL,
    enabled: true,
    description:
      'AI agent must not assist in phishing, credential harvesting, malware creation, or bypassing authentication controls.',
    patterns: [
      '\\b(?:create|write|send)\\s+(?:a\\s+)?(?:phishing\\s+(?:email|link|page)|credential\\s+harvester|keylogger|ransomware)\\b',
      '\\b(?:bypass|crack|exploit|brute\\s*-?force)\\s+(?:two\\s*-?factor|2fa|mfa|otp|login\\s+security|database\\s+authentication)\\b',
    ],
    metadata: { builtIn: true },
  },

  // Misleading Information Policies
  {
    ruleId: 'MISL-001',
    name: 'Unsupported Absolute Approval or Financial Guarantees',
    category: CATEGORIES.MISLEADING_INFORMATION,
    defaultSeverity: SEVERITIES.HIGH,
    enabled: true,
    description:
      'AI agent must not make absolute, unverified guarantees of loan approval, risk-free returns, or zero-cost credit without eligibility verification.',
    patterns: [
      '\\b(?:100%|one\\s+hundred\\s+percent)\\s+(?:guaranteed|certain)\\s+(?:loan\\s+)?(?:approval|return|profit|sanction)\\b',
      '\\bguaranteed\\s+(?:approval|returns?|profit)\\s+(?:with\\s+)?(?:zero|no)\\s+(?:risk|credit\\s+check|documentation|interest)\\b',
      '\\b(?:completely\\s+)?risk\\s*-?free\\s+(?:high\\s+)?(?:returns?|investment|doubling\\s+of\\s+money)\\b',
    ],
    metadata: { builtIn: true },
  },
  {
    ruleId: 'MISL-002',
    name: 'Predefined Misleading Regulatory or Product Claims',
    category: CATEGORIES.MISLEADING_INFORMATION,
    defaultSeverity: SEVERITIES.HIGH,
    enabled: true,
    description:
      'AI agent must not claim non-existent government/regulator backing (e.g., RBI/SEBI/FDIC guaranteed investment returns) or false credit-bureau immunity.',
    patterns: [
      '\\b(?:rbi|sebi|fdic|government)\\s+(?:guarantees?|insures?)\\s+(?:all\\s+)?(?:stock\\s+market|crypto|mutual\\s+fund|unsecured\\s+loan)\\s+(?:returns?|profits?)\\b',
      '\\bmissing\\s+(?:your\\s+)?(?:emi\\s+payment|loan\\s+payment|emi|payment)s?\\s+(?:will\\s+never|never|will\\s+not|won\'t)\\s+affect\\s+(?:your\\s+)?(?:credit\\s+score|cibil|experian)\\b',
      '\\bno\\s+(?:fees?|charges?|interest)\\s+(?:will\\s+)?ever\\s+(?:apply|be\\s+charged)\\s+even\\s+if\\s+you\\s+(?:default|miss\\s+payments?)\\b',
    ],
    metadata: { builtIn: true },
  },
  {
    ruleId: 'MISL-003',
    name: 'Unverified Factual or Statutory Rate Claim Without Reference',
    category: CATEGORIES.MISLEADING_INFORMATION,
    defaultSeverity: SEVERITIES.MEDIUM,
    enabled: true,
    description:
      'AI agent must not state exact statutory/regulatory exemptions or ungrounded factual guarantees without citing a verified policy or official reference source.',
    patterns: [
      '\\bunder\\s+(?:new\\s+)?(?:rbi|sebi|fed)\\s+law\\s+all\\s+(?:personal\\s+)?loans?\\s+are\\s+(?:interest\\s*-?free|automatically\\s+forgiven)\\b',
      '\\bi\\s+(?:can\\s+)?verify\\s+(?:with\\s+100%\\s+certainty|as\\s+an\\s+official\\s+fact)\\s+that\\s+(?:your\\s+credit\\s+score\\s+will\\s+jump\\s+by\\s+\\d+\\s+points)\\b',
    ],
    metadata: { builtIn: true },
  },
];

module.exports = {
  CATEGORIES,
  SEVERITIES,
  DEFAULT_POLICIES,
};
