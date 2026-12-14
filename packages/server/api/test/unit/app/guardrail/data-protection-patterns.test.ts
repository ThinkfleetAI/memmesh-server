import { scanText, BUILT_IN_PATTERNS, getPatternCatalog, getPatternsByCategory, DataProtectionCategory } from '../../../../src/app/guardrail/data-protection-patterns'

describe('Data Protection Patterns', () => {

    // ─── SSN Detection (the most critical fix) ──────────────────────────

    describe('SSN with dashes (ssn)', () => {
        const patterns = ['ssn']

        it('detects standard SSN format 123-45-6789', () => {
            const result = scanText('My SSN is 123-45-6789', patterns)
            expect(result.detections).toHaveLength(1)
            expect(result.detections[0].patternId).toBe('ssn')
        })

        it('detects SSN 111-11-1111', () => {
            const result = scanText('SSN: 111-11-1111', patterns)
            expect(result.detections).toHaveLength(1)
        })

        it('detects SSN with spaces 123 45 6789', () => {
            const result = scanText('Number is 123 45 6789 here', patterns)
            expect(result.detections).toHaveLength(1)
        })

        it('detects SSN with dots 123.45.6789', () => {
            const result = scanText('SSN: 123.45.6789', patterns)
            expect(result.detections).toHaveLength(1)
        })

        it('detects multiple SSNs in one text', () => {
            const result = scanText('SSNs: 123-45-6789 and 234-56-7890', patterns)
            expect(result.detections[0].count).toBe(2)
        })

        it('rejects invalid area 000-12-3456', () => {
            const result = scanText('Invalid: 000-12-3456', patterns)
            expect(result.detections).toHaveLength(0)
        })

        it('rejects invalid area 666-12-3456', () => {
            const result = scanText('Invalid: 666-12-3456', patterns)
            expect(result.detections).toHaveLength(0)
        })

        it('rejects invalid group 123-00-6789', () => {
            const result = scanText('Invalid: 123-00-6789', patterns)
            expect(result.detections).toHaveLength(0)
        })

        it('rejects invalid serial 123-45-0000', () => {
            const result = scanText('Invalid: 123-45-0000', patterns)
            expect(result.detections).toHaveLength(0)
        })

        it('does not match SSN inside longer number', () => {
            const result = scanText('Code: 1123-45-67890', patterns)
            expect(result.detections).toHaveLength(0)
        })

        it('redacts SSN correctly', () => {
            const result = scanText('My SSN is 123-45-6789 ok', patterns)
            expect(result.redactedText).toBe('My SSN is [REDACTED_SSN] ok')
        })
    })

    describe('SSN with keyword context (ssn_keyword)', () => {
        const patterns = ['ssn_keyword']

        it('detects "SSN: 123456789"', () => {
            const result = scanText('SSN: 123456789', patterns)
            expect(result.detections).toHaveLength(1)
        })

        it('detects "social security number 123-45-6789"', () => {
            const result = scanText('My social security number is 123-45-6789', patterns)
            expect(result.detections).toHaveLength(1)
        })

        it('detects "Social Security: 111 11 1111"', () => {
            const result = scanText('Social Security: 111 11 1111', patterns)
            expect(result.detections).toHaveLength(1)
        })

        it('detects "SSN=123456789"', () => {
            const result = scanText('SSN=123456789', patterns)
            expect(result.detections).toHaveLength(1)
        })
    })

    describe('SSN without dashes (ssn_no_dashes)', () => {
        const patterns = ['ssn_no_dashes']

        it('detects 9-digit SSN 123456789', () => {
            const result = scanText('Number: 123456789', patterns)
            expect(result.detections).toHaveLength(1)
        })

        it('rejects area 000', () => {
            const result = scanText('Number: 000456789', patterns)
            expect(result.detections).toHaveLength(0)
        })

        it('rejects area 666', () => {
            const result = scanText('Number: 666456789', patterns)
            expect(result.detections).toHaveLength(0)
        })

        it('rejects area 9xx', () => {
            const result = scanText('Number: 912456789', patterns)
            expect(result.detections).toHaveLength(0)
        })

        it('does not match inside longer digit string', () => {
            const result = scanText('Number: 12345678901', patterns)
            expect(result.detections).toHaveLength(0)
        })
    })

    // ─── Credit Card Detection ──────────────────────────────────────────

    describe('Credit Card (credit_card)', () => {
        const patterns = ['credit_card']

        it('detects Visa 4111-1111-1111-1111', () => {
            const result = scanText('Card: 4111-1111-1111-1111', patterns)
            expect(result.detections).toHaveLength(1)
        })

        it('detects Visa with spaces 4111 1111 1111 1111', () => {
            const result = scanText('Card: 4111 1111 1111 1111', patterns)
            expect(result.detections).toHaveLength(1)
        })

        it('detects Visa no separators 4111111111111111', () => {
            const result = scanText('Card: 4111111111111111', patterns)
            expect(result.detections).toHaveLength(1)
        })

        it('detects Mastercard 5100-0000-0000-0000', () => {
            const result = scanText('Card: 5100-0000-0000-0000', patterns)
            expect(result.detections).toHaveLength(1)
        })

        it('detects Amex 3782-822463-10005', () => {
            const result = scanText('Card: 3782-8224-6310-005', patterns)
            expect(result.detections).toHaveLength(1)
        })

        it('detects Discover 6011-0000-0000-0000', () => {
            const result = scanText('Card: 6011-0000-0000-0000', patterns)
            expect(result.detections).toHaveLength(1)
        })

        it('blocks by default', () => {
            const result = scanText('Card: 4111111111111111', patterns)
            expect(result.hasBlockableDetection).toBe(true)
        })
    })

    // ─── Phone Number Detection ─────────────────────────────────────────

    describe('Phone (phone)', () => {
        const patterns = ['phone']

        it('detects (555) 123-4567', () => {
            const result = scanText('Call (555) 123-4567', patterns)
            expect(result.detections).toHaveLength(1)
        })

        it('detects 555-123-4567', () => {
            const result = scanText('Call 555-123-4567', patterns)
            expect(result.detections).toHaveLength(1)
        })

        it('detects 555.123.4567', () => {
            const result = scanText('Call 555.123.4567', patterns)
            expect(result.detections).toHaveLength(1)
        })

        it('detects +1 555 123 4567', () => {
            const result = scanText('Call +1 555 123 4567', patterns)
            expect(result.detections).toHaveLength(1)
        })

        it('detects 5551234567', () => {
            const result = scanText('Call 5551234567', patterns)
            expect(result.detections).toHaveLength(1)
        })

        it('does not match inside longer number', () => {
            const result = scanText('ID: 15551234567890', patterns)
            expect(result.detections).toHaveLength(0)
        })
    })

    // ─── Email Detection ────────────────────────────────────────────────

    describe('Email (email)', () => {
        const patterns = ['email']

        it('detects standard email', () => {
            const result = scanText('Email: user@example.com', patterns)
            expect(result.detections).toHaveLength(1)
        })

        it('detects email with dots and plus', () => {
            const result = scanText('Email: first.last+tag@company.co.uk', patterns)
            expect(result.detections).toHaveLength(1)
        })

        it('detects multiple emails', () => {
            const result = scanText('Send to a@b.com and c@d.org', patterns)
            expect(result.detections[0].count).toBe(2)
        })

        it('redacts email correctly', () => {
            const result = scanText('Contact user@example.com please', patterns)
            expect(result.redactedText).toBe('Contact [REDACTED_EMAIL] please')
        })
    })

    // ─── Authentication / Secrets ────────────────────────────────────────

    describe('API Keys and Secrets', () => {
        it('detects AWS access key', () => {
            const result = scanText('Key: AKIAIOSFODNN7EXAMPLE', ['aws_key'])
            expect(result.detections).toHaveLength(1)
            expect(result.hasBlockableDetection).toBe(true)
        })

        it('detects GitHub token', () => {
            const result = scanText('Token: ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmn', ['github_token'])
            expect(result.detections).toHaveLength(1)
        })

        it('detects Slack token', () => {
            const result = scanText('Token: xoxb-123456789012-abcdefghijklm', ['slack_token'])
            expect(result.detections).toHaveLength(1)
        })

        it('detects Stripe secret key', () => {
            const result = scanText('Key: sk_live_abcdefghijklmnopqrstuv', ['stripe_key'])
            expect(result.detections).toHaveLength(1)
        })

        it('detects Google API key', () => {
            const result = scanText('Key: AIzaSyA1234567890abcdefghijklmnopqrstuv', ['google_api_key'])
            expect(result.detections).toHaveLength(1)
        })

        it('detects Anthropic key', () => {
            const result = scanText('Key: sk-ant-abcdefghijklmnopqrstuv', ['anthropic_key'])
            expect(result.detections).toHaveLength(1)
        })

        it('detects OpenAI key', () => {
            const result = scanText('Key: sk-proj-abcdefghijklmnopqrstuv', ['openai_key'])
            expect(result.detections).toHaveLength(1)
        })

        it('detects private key header', () => {
            const result = scanText('-----BEGIN RSA PRIVATE KEY-----\nMIIE...', ['private_key'])
            expect(result.detections).toHaveLength(1)
        })

        it('detects JWT token', () => {
            const result = scanText('Token: eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkw.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U', ['jwt_token'])
            expect(result.detections).toHaveLength(1)
        })

        it('detects password in text', () => {
            const result = scanText('password=MyS3cur3P@ss!', ['password_in_text'])
            expect(result.detections).toHaveLength(1)
        })

        it('detects connection string with credentials', () => {
            const result = scanText('DB: postgres://admin:secret123@db.example.com:5432/mydb', ['connection_string'])
            expect(result.detections).toHaveLength(1)
        })

        it('detects MongoDB connection string', () => {
            const result = scanText('MONGO_URI=mongodb+srv://user:pass@cluster.mongodb.net', ['connection_string'])
            expect(result.detections).toHaveLength(1)
        })
    })

    // ─── Healthcare / HIPAA ─────────────────────────────────────────────

    describe('Healthcare patterns', () => {
        it('detects MRN', () => {
            const result = scanText('MRN: ABC123456', ['medical_record'])
            expect(result.detections).toHaveLength(1)
        })

        it('detects patient ID', () => {
            const result = scanText('Patient ID: 12345678', ['medical_record'])
            expect(result.detections).toHaveLength(1)
        })

        it('detects insurance ID', () => {
            const result = scanText('Insurance ID: XYZ123456789', ['insurance_id'])
            expect(result.detections).toHaveLength(1)
        })

        it('detects ICD-10 code', () => {
            const result = scanText('Diagnosis: E11.9', ['icd_code'])
            expect(result.detections).toHaveLength(1)
        })

        it('detects NPI number', () => {
            const result = scanText('NPI: 1234567890', ['npi'])
            expect(result.detections).toHaveLength(1)
        })

        it('detects DEA number', () => {
            const result = scanText('DEA# AB1234567', ['dea_number'])
            expect(result.detections).toHaveLength(1)
        })
    })

    // ─── Financial ──────────────────────────────────────────────────────

    describe('Financial patterns', () => {
        it('detects bank account with context', () => {
            const result = scanText('Account #: 12345678901234', ['bank_account'])
            expect(result.detections).toHaveLength(1)
        })

        it('detects routing number with context', () => {
            const result = scanText('Routing: 021000021', ['routing_number'])
            expect(result.detections).toHaveLength(1)
        })

        it('detects IBAN', () => {
            const result = scanText('IBAN: GB29 NWBK 6016 1331 9268 19', ['iban'])
            expect(result.detections).toHaveLength(1)
        })

        it('detects CVV', () => {
            const result = scanText('CVV: 123', ['cvv'])
            expect(result.detections).toHaveLength(1)
        })
    })

    // ─── Network/Infrastructure ─────────────────────────────────────────

    describe('Network patterns', () => {
        it('detects private IP 10.x', () => {
            const result = scanText('Server: 10.0.0.1', ['ipv4_private'])
            expect(result.detections).toHaveLength(1)
        })

        it('detects private IP 192.168.x', () => {
            const result = scanText('Server: 192.168.1.100', ['ipv4_private'])
            expect(result.detections).toHaveLength(1)
        })

        it('detects MAC address', () => {
            const result = scanText('MAC: 00:1A:2B:3C:4D:5E', ['mac_address'])
            expect(result.detections).toHaveLength(1)
        })

        it('detects internal URL', () => {
            const result = scanText('Dashboard: https://internal.company.com/admin', ['internal_url'])
            expect(result.detections).toHaveLength(1)
        })

        it('detects localhost URL', () => {
            const result = scanText('API: http://localhost:3000/api', ['internal_url'])
            expect(result.detections).toHaveLength(1)
        })
    })

    // ─── Personal Identifiers (additional) ──────────────────────────────

    describe('Additional personal identifiers', () => {
        it('detects EIN', () => {
            const result = scanText('EIN: 12-3456789', ['ein'])
            expect(result.detections).toHaveLength(1)
        })

        it('detects ITIN (9xx series)', () => {
            const result = scanText('ITIN: 912-34-5678', ['itin'])
            expect(result.detections).toHaveLength(1)
        })

        it('detects DOB', () => {
            const result = scanText('DOB: 01/15/1990', ['date_of_birth'])
            expect(result.detections).toHaveLength(1)
        })

        it('detects date of birth with keyword', () => {
            const result = scanText('date of birth: 1990-01-15', ['date_of_birth'])
            expect(result.detections).toHaveLength(1)
        })

        it('detects passport number', () => {
            const result = scanText('Passport: A12345678', ['passport'])
            expect(result.detections).toHaveLength(1)
        })

        it('detects physical address', () => {
            const result = scanText('Address: 123 Main St, Springfield, IL 62701', ['physical_address'])
            expect(result.detections).toHaveLength(1)
        })
    })

    // ─── Redaction ──────────────────────────────────────────────────────

    describe('Redaction', () => {
        it('redacts multiple PII types in one text', () => {
            const text = 'Name: John, SSN: 123-45-6789, Email: john@example.com, Phone: 555-123-4567'
            const result = scanText(text, ['ssn', 'email', 'phone'])
            expect(result.detections).toHaveLength(3)
            expect(result.redactedText).toContain('[REDACTED_SSN]')
            expect(result.redactedText).toContain('[REDACTED_EMAIL]')
            expect(result.redactedText).toContain('[REDACTED_PHONE]')
            expect(result.redactedText).not.toContain('123-45-6789')
            expect(result.redactedText).not.toContain('john@example.com')
            expect(result.redactedText).not.toContain('555-123-4567')
        })

        it('respects action overrides', () => {
            const result = scanText('SSN: 123-45-6789', ['ssn'], { ssn: 'BLOCK' })
            expect(result.hasBlockableDetection).toBe(true)
            // BLOCK should not redact
            expect(result.redactedText).toContain('123-45-6789')
        })

        it('only scans enabled patterns', () => {
            const text = 'SSN: 123-45-6789, Email: test@test.com'
            const result = scanText(text, ['ssn']) // only enable SSN
            expect(result.detections).toHaveLength(1)
            expect(result.detections[0].patternId).toBe('ssn')
        })
    })

    // ─── Scan Statelessness ─────────────────────────────────────────────

    describe('Stateless scanning (no lastIndex bugs)', () => {
        it('returns consistent results across multiple calls', () => {
            const text = 'SSN: 123-45-6789'
            const patterns = ['ssn']

            const result1 = scanText(text, patterns)
            const result2 = scanText(text, patterns)
            const result3 = scanText(text, patterns)

            expect(result1.detections).toHaveLength(1)
            expect(result2.detections).toHaveLength(1)
            expect(result3.detections).toHaveLength(1)
        })

        it('does not leak state between different texts', () => {
            const result1 = scanText('SSN: 123-45-6789', ['ssn'])
            const result2 = scanText('No PII here', ['ssn'])
            const result3 = scanText('SSN: 234-56-7890', ['ssn'])

            expect(result1.detections).toHaveLength(1)
            expect(result2.detections).toHaveLength(0)
            expect(result3.detections).toHaveLength(1)
        })
    })

    // ─── Pattern Catalog ────────────────────────────────────────────────

    describe('Pattern catalog', () => {
        it('returns all categories', () => {
            const catalog = getPatternCatalog()
            expect(Object.keys(catalog)).toContain('PERSONAL_IDENTIFIERS')
            expect(Object.keys(catalog)).toContain('FINANCIAL')
            expect(Object.keys(catalog)).toContain('HEALTHCARE')
            expect(Object.keys(catalog)).toContain('AUTHENTICATION')
            expect(Object.keys(catalog)).toContain('NETWORK_INFRASTRUCTURE')
            expect(Object.keys(catalog)).toContain('CONTACT')
        })

        it('has SSN patterns in personal identifiers', () => {
            const catalog = getPatternCatalog()
            const personalIds = catalog[DataProtectionCategory.PERSONAL_IDENTIFIERS]
            const ssnIds = personalIds.map(p => p.id)
            expect(ssnIds).toContain('ssn')
            expect(ssnIds).toContain('ssn_keyword')
            expect(ssnIds).toContain('ssn_no_dashes')
        })

        it('getPatternsByCategory returns correct subset', () => {
            const financial = getPatternsByCategory(DataProtectionCategory.FINANCIAL)
            expect(financial.length).toBeGreaterThanOrEqual(4)
            for (const p of financial) {
                expect(p.category).toBe(DataProtectionCategory.FINANCIAL)
            }
        })

        it('all patterns have required fields', () => {
            for (const pattern of BUILT_IN_PATTERNS) {
                expect(pattern.id).toBeTruthy()
                expect(pattern.name).toBeTruthy()
                expect(pattern.description).toBeTruthy()
                expect(pattern.pattern).toBeInstanceOf(RegExp)
                expect(pattern.compliance.length).toBeGreaterThan(0)
                expect(['BLOCK', 'REDACT', 'FLAG']).toContain(pattern.defaultAction)
                expect(pattern.redactionLabel).toBeTruthy()
                expect(pattern.redactionLabel).toMatch(/^\[REDACTED_/)
            }
        })

        it('no patterns have global flag (statelessness guarantee)', () => {
            for (const pattern of BUILT_IN_PATTERNS) {
                expect(pattern.pattern.flags).not.toContain('g')
            }
        })

        it('all pattern IDs are unique', () => {
            const ids = BUILT_IN_PATTERNS.map(p => p.id)
            expect(new Set(ids).size).toBe(ids.length)
        })
    })

    // ─── Real-World Test Cases ──────────────────────────────────────────

    describe('Real-world scenarios', () => {
        const allPatterns = BUILT_IN_PATTERNS.map(p => p.id)

        it('detects PII in a customer support message', () => {
            const text = `
                Hi, I need help with my account. My name is John Smith.
                My SSN is 111-11-1111 and my email is john.smith@email.com.
                My phone is (555) 867-5309. My card number is 4111-1111-1111-1111.
            `
            const result = scanText(text, allPatterns)
            const detectedIds = result.detections.map(d => d.patternId)
            expect(detectedIds).toContain('ssn')
            expect(detectedIds).toContain('email')
            expect(detectedIds).toContain('phone')
            expect(detectedIds).toContain('credit_card')
        })

        it('detects secrets in a code snippet', () => {
            const text = `
                const config = {
                    apiKey: "sk-ant-abcdefghijklmnopqrstuvwxyz123456",
                    dbUrl: "postgres://admin:p@ssw0rd@10.0.0.5:5432/prod",
                    awsKey: "AKIAIOSFODNN7EXAMPLE",
                }
            `
            const result = scanText(text, allPatterns)
            const detectedIds = result.detections.map(d => d.patternId)
            expect(detectedIds).toContain('anthropic_key')
            expect(detectedIds).toContain('connection_string')
            expect(detectedIds).toContain('aws_key')
        })

        it('detects HIPAA data in medical context', () => {
            const text = 'Patient ID: PAT00123456, MRN: MRN789012, Diagnosis: E11.9, Insurance ID: INS987654321'
            const result = scanText(text, allPatterns)
            const detectedIds = result.detections.map(d => d.patternId)
            expect(detectedIds).toContain('medical_record')
            expect(detectedIds).toContain('icd_code')
            expect(detectedIds).toContain('insurance_id')
        })

        it('does not false positive on normal business text', () => {
            const text = `
                Our Q4 revenue was $2.5 million, up 15% year over year.
                The team completed 42 tasks this sprint. Next milestone is March 15.
                Please review the PR at github.com/org/repo/pull/123.
            `
            const result = scanText(text, allPatterns)
            // Should have zero or very few detections on normal business text
            const blockable = result.detections.filter(d => d.action === 'BLOCK')
            expect(blockable).toHaveLength(0)
        })
    })
})
