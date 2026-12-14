export enum EditionSlug {
    GROWTH_OS = 'growth-os',
    PRINT_SHOP = 'print-shop',
    INSURSTACK = 'insurstack',
    WHISP = 'whisp',
    LEGALSTACK = 'legalstack',
    MEDSTACK = 'medstack',
    THINKFLEET = 'thinkfleet',
}

export enum EditionCompliance {
    HIPAA = 'HIPAA',
    SOC2 = 'SOC2',
    GLBA = 'GLBA',
    PCI = 'PCI',
    GDPR = 'GDPR',
    ISO_42001 = 'ISO_42001',
    EU_AI_ACT = 'EU_AI_ACT',
    NIST_AI_RMF = 'NIST_AI_RMF',
    FEDRAMP_MODERATE = 'FEDRAMP_MODERATE',
}

export enum EditionOnboardingStepKind {
    PROFILE = 'profile',
    BUSINESS_INFO = 'business_info',
    CONNECT_CHANNELS = 'connect_channels',
    CONNECT_CRM = 'connect_crm',
    IMPORT_CUSTOMERS = 'import_customers',
    SELECT_PERSONAS = 'select_personas',
    CONFIGURE_VOICE = 'configure_voice',
    TEST_RUN = 'test_run',
    CUSTOM = 'custom',
}
