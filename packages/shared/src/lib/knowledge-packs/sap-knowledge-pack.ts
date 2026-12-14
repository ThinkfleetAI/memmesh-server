/**
 * SAP Knowledge Pack
 *
 * Comprehensive reference for AI agents interacting with SAP systems.
 * Covers table naming conventions (German roots), module structure,
 * common query patterns, and cross-module relationship mapping.
 *
 * This pack is injected into agent system prompts when SAP/database
 * tools are enabled, giving agents deep SAP domain knowledge.
 */

export const SAP_KNOWLEDGE_PACK = {
    id: 'sap-erp',
    displayName: 'SAP / ERP Knowledge Pack',
    version: '1.0.0',

    /**
     * Injected into agent system prompt when SAP tools are active.
     * Kept under 4000 tokens to leave room for other instructions.
     */
    systemPromptGuidance: `
## SAP System Knowledge

You have access to SAP systems via OData. SAP uses German abbreviations for table and field names.
Always use database_search_schema first to find the right entities before querying.

### Key Naming Conventions
- Table names: German abbreviation (VBAK = Verkaufsbeleg Kopf = Sales Document Header)
- Fields ending in -NR: Number/ID (MATNR = Material Number, KUNNR = Customer Number)
- Fields ending in -DAT: Date (ERDAT = Created Date, AEDAT = Changed Date)
- Fields ending in -NAM: Name/User (ERNAM = Created By)
- Prefix A_: OData entity set wrapper (A_SalesOrder wraps VBAK)

### Module Prefixes
- V*: Sales/Distribution (VBAK, VBRK, VBAP)
- M*: Materials (MARA, MARC, MARD, MSEG)
- EK*: Purchasing (EKKO, EKPO, EBAN)
- B*: Finance/Accounting (BKPF, BSEG, BSID)
- CS*: Controlling (CSKS, CSKA)
- AF*: Production (AFKO, AFPO)
- PA*: HR (PA0001, PA0002)
- LI*: Delivery/Vendor (LIKP, LIPS, LFA1)
- KN*: Customer (KNA1, KNVV)
- T*: Config/Customizing tables (T001 = Company Codes)

### Common Query Patterns
1. Sales Orders: A_SalesOrder or VBAK (header) + VBAP (items)
2. Purchase Orders: A_PurchaseOrder or EKKO (header) + EKPO (items)
3. Invoices: A_BillingDocument or VBRK (header) + VBRP (items)
4. Material Master: A_Product or MARA (general) + MARC (plant) + MAKT (text)
5. Customer Master: A_BusinessPartner or KNA1 (general) + KNVV (sales)
6. Vendor Master: A_Supplier or LFA1
7. G/L Accounts: A_GLAccountInChartOfAccounts or SKA1
8. Cost Centers: A_CostCenter or CSKS
9. Open Items: BSID (customer) / BSIK (vendor)

### OData Query Tips
- Use $filter for WHERE: $filter=SalesOrder eq '12345'
- Use $select for columns: $select=SalesOrder,SoldToParty,NetAmount
- Use $expand for joins: $expand=to_Item (navigation property)
- Use $top/$skip for paging: $top=100&$skip=200
- Date format: datetime'2024-01-15T00:00:00'

### Cross-Module Joins
- Sales → Finance: VBAK.VBELN links to VBRK.AUBEL (billing ref to sales)
- PO → Invoice: EKKO.EBELN links to RSEG.EBELN (invoice verification)
- Material → Stock: MARA.MATNR links to MARD (stock by storage location)
- Customer → Sales: KNA1.KUNNR links to VBAK.KUNNR
`.trim(),

    /**
     * Detailed table glossary for RAG/embedding storage.
     * Each entry is a standalone document suitable for vector search.
     */
    tableGlossary: [
        // ── Sales & Distribution (SD) ──
        {
            module: 'SD',
            moduleName: 'Sales & Distribution',
            tables: [
                { name: 'VBAK', german: 'Verkaufsbeleg Kopf', english: 'Sales Document Header', description: 'Header data for sales orders, quotations, contracts. Key: VBELN (document number). Links to VBAP (items), KNA1 (customer via KUNNR).', keyFields: ['VBELN'], commonFields: ['AUART (order type)', 'KUNNR (customer)', 'VKORG (sales org)', 'NETWR (net value)', 'WAERK (currency)', 'ERDAT (created date)'] },
                { name: 'VBAP', german: 'Verkaufsbeleg Position', english: 'Sales Document Item', description: 'Line items for sales orders. Key: VBELN + POSNR. Links to MARA (material via MATNR).', keyFields: ['VBELN', 'POSNR'], commonFields: ['MATNR (material)', 'KWMENG (quantity)', 'NETWR (net value)', 'WERKS (plant)'] },
                { name: 'VBEP', german: 'Verkaufsbeleg Einteilungen', english: 'Sales Document Schedule Lines', description: 'Delivery schedule lines for sales items. Key: VBELN + POSNR + ETENR.', keyFields: ['VBELN', 'POSNR', 'ETENR'], commonFields: ['EDATU (delivery date)', 'WMENG (order quantity)'] },
                { name: 'VBRK', german: 'Faktura Kopf', english: 'Billing Document Header', description: 'Invoice/billing headers. Key: VBELN. Links back to sales via AUBEL.', keyFields: ['VBELN'], commonFields: ['FKART (billing type)', 'KUNAG (sold-to)', 'NETWR (net value)', 'WAERK (currency)'] },
                { name: 'VBRP', german: 'Faktura Position', english: 'Billing Document Item', description: 'Invoice line items. Key: VBELN + POSNR.', keyFields: ['VBELN', 'POSNR'], commonFields: ['MATNR (material)', 'FKIMG (billed quantity)', 'NETWR (net value)'] },
                { name: 'LIKP', german: 'Lieferung Kopf', english: 'Delivery Header', description: 'Outbound delivery headers. Key: VBELN.', keyFields: ['VBELN'], commonFields: ['LFART (delivery type)', 'KUNNR (ship-to)', 'WADAT (planned goods issue date)'] },
                { name: 'LIPS', german: 'Lieferung Position', english: 'Delivery Item', description: 'Delivery line items. Key: VBELN + POSNR.', keyFields: ['VBELN', 'POSNR'], commonFields: ['MATNR (material)', 'LFIMG (delivery quantity)', 'WERKS (plant)'] },
                { name: 'KNA1', german: 'Kundenstamm Allgemein', english: 'Customer Master General', description: 'Central customer data. Key: KUNNR (customer number).', keyFields: ['KUNNR'], commonFields: ['NAME1 (name)', 'ORT01 (city)', 'LAND1 (country)', 'STRAS (street)'] },
                { name: 'KNVV', german: 'Kundenstamm Vertrieb', english: 'Customer Master Sales', description: 'Sales-area-specific customer data. Key: KUNNR + VKORG + VTWEG + SPART.', keyFields: ['KUNNR', 'VKORG', 'VTWEG', 'SPART'], commonFields: ['BZIRK (sales district)', 'KDGRP (customer group)', 'WAERS (currency)'] },
            ],
        },
        // ── Materials Management (MM) ──
        {
            module: 'MM',
            moduleName: 'Materials Management',
            tables: [
                { name: 'MARA', german: 'Material Allgemein', english: 'Material Master General', description: 'Central material data. Key: MATNR (material number).', keyFields: ['MATNR'], commonFields: ['MTART (material type)', 'MATKL (material group)', 'MEINS (base unit)', 'BRGEW (gross weight)'] },
                { name: 'MARC', german: 'Material Werk', english: 'Material Plant Data', description: 'Plant-specific material data (MRP, procurement). Key: MATNR + WERKS.', keyFields: ['MATNR', 'WERKS'], commonFields: ['DISMM (MRP type)', 'DISPO (MRP controller)', 'EKGRP (purchasing group)', 'PLIFZ (planned delivery time)'] },
                { name: 'MARD', german: 'Material Lagerort', english: 'Material Storage Location', description: 'Stock quantities by storage location. Key: MATNR + WERKS + LGORT.', keyFields: ['MATNR', 'WERKS', 'LGORT'], commonFields: ['LABST (unrestricted stock)', 'INSME (quality inspection stock)', 'SPEME (blocked stock)'] },
                { name: 'MAKT', german: 'Material Kurztext', english: 'Material Description', description: 'Material text in different languages. Key: MATNR + SPRAS.', keyFields: ['MATNR', 'SPRAS'], commonFields: ['MAKTX (description text)'] },
                { name: 'EKKO', german: 'Einkaufsbeleg Kopf', english: 'Purchase Order Header', description: 'PO headers. Key: EBELN (PO number).', keyFields: ['EBELN'], commonFields: ['BSART (document type)', 'LIFNR (vendor)', 'BUKRS (company code)', 'BEDAT (PO date)', 'RLWRT (total value)'] },
                { name: 'EKPO', german: 'Einkaufsbeleg Position', english: 'Purchase Order Item', description: 'PO line items. Key: EBELN + EBELP.', keyFields: ['EBELN', 'EBELP'], commonFields: ['MATNR (material)', 'MENGE (PO quantity)', 'NETPR (net price)', 'WERKS (plant)'] },
                { name: 'EBAN', german: 'Einkaufsbanf', english: 'Purchase Requisition', description: 'Purchase requisitions. Key: BANFN + BNFPO.', keyFields: ['BANFN', 'BNFPO'], commonFields: ['MATNR (material)', 'MENGE (quantity)', 'LFDAT (delivery date)'] },
                { name: 'LFA1', german: 'Lieferantenstamm Allgemein', english: 'Vendor Master General', description: 'Central vendor data. Key: LIFNR (vendor number).', keyFields: ['LIFNR'], commonFields: ['NAME1 (name)', 'ORT01 (city)', 'LAND1 (country)', 'STRAS (street)'] },
            ],
        },
        // ── Finance (FI) ──
        {
            module: 'FI',
            moduleName: 'Finance / Accounting',
            tables: [
                { name: 'BKPF', german: 'Buchhaltung Kopf', english: 'Accounting Document Header', description: 'FI document headers. Key: BUKRS + BELNR + GJAHR.', keyFields: ['BUKRS', 'BELNR', 'GJAHR'], commonFields: ['BLART (document type)', 'BUDAT (posting date)', 'BLDAT (document date)', 'WAERS (currency)', 'XBLNR (reference)'] },
                { name: 'BSEG', german: 'Buchhaltung Segment', english: 'Accounting Document Line Item', description: 'FI document line items (cluster table — use BSID/BSIK/BSAD/BSAK for reporting).', keyFields: ['BUKRS', 'BELNR', 'GJAHR', 'BUZEI'], commonFields: ['HKONT (G/L account)', 'DMBTR (amount in local currency)', 'WRBTR (amount in doc currency)'] },
                { name: 'BSID', german: 'Buchhaltung Debitoren', english: 'Customer Open Items', description: 'Open accounts receivable items. Key: BUKRS + KUNNR + UMSKS + UMSKZ + AUGDT + AUGBL + ZUONR + GJAHR + BELNR + BUZEI.', keyFields: ['BUKRS', 'KUNNR', 'BELNR', 'GJAHR'], commonFields: ['DMBTR (amount)', 'ZFBDT (baseline date)', 'ZBD1T (payment terms days)'] },
                { name: 'BSIK', german: 'Buchhaltung Kreditoren', english: 'Vendor Open Items', description: 'Open accounts payable items. Same structure as BSID but for vendors.', keyFields: ['BUKRS', 'LIFNR', 'BELNR', 'GJAHR'], commonFields: ['DMBTR (amount)', 'ZFBDT (baseline date)', 'ZBD1T (payment terms days)'] },
                { name: 'SKA1', german: 'Sachkontenstamm', english: 'G/L Account Master', description: 'Chart of accounts level G/L master. Key: KTOPL + SAKNR.', keyFields: ['KTOPL', 'SAKNR'], commonFields: ['TXT20 (short text)', 'TXT50 (long text)', 'KTOKS (G/L account group)'] },
                { name: 'T001', german: 'Tabelle Buchungskreis', english: 'Company Codes', description: 'Company code master. Key: BUKRS.', keyFields: ['BUKRS'], commonFields: ['BUTXT (company name)', 'ORT01 (city)', 'LAND1 (country)', 'WAERS (local currency)'] },
            ],
        },
        // ── Controlling (CO) ──
        {
            module: 'CO',
            moduleName: 'Controlling',
            tables: [
                { name: 'CSKS', german: 'Kostenstelle Stamm', english: 'Cost Center Master', description: 'Cost center master data. Key: KOKRS + KOSTL + DATBI.', keyFields: ['KOKRS', 'KOSTL', 'DATBI'], commonFields: ['KTEXT (description)', 'VERAK (responsible person)', 'KOSAR (cost center category)'] },
                { name: 'CSKA', german: 'Kostenart Stamm', english: 'Cost Element Master', description: 'Primary/secondary cost elements. Key: KOKRS + KSTAR + DATBI.', keyFields: ['KOKRS', 'KSTAR', 'DATBI'], commonFields: ['KTEXT (description)', 'KATYP (cost element category)'] },
                { name: 'COEP', german: 'CO Einzelposten', english: 'CO Line Items', description: 'Actual cost line items. Key: KOKRS + BELNR + BUZEI.', keyFields: ['KOKRS', 'BELNR', 'BUZEI'], commonFields: ['OBJNR (object number)', 'KSTAR (cost element)', 'WKGBTR (amount)', 'BEKNZ (debit/credit)'] },
            ],
        },
        // ── Production Planning (PP) ──
        {
            module: 'PP',
            moduleName: 'Production Planning',
            tables: [
                { name: 'AFKO', german: 'Auftrags Kopf', english: 'Production Order Header', description: 'Production/process order headers. Key: AUFNR (order number).', keyFields: ['AUFNR'], commonFields: ['PLNBEZ (material)', 'GAMNG (total order quantity)', 'GSTRP (basic start date)', 'GLTRP (basic finish date)'] },
                { name: 'AFPO', german: 'Auftrags Position', english: 'Production Order Item', description: 'Order item data with material and quantities.', keyFields: ['AUFNR', 'POSNR'], commonFields: ['MATNR (material)', 'PSMNG (order quantity)', 'WERKS (plant)'] },
            ],
        },
        // ── Plant Maintenance (PM) ──
        {
            module: 'PM',
            moduleName: 'Plant Maintenance',
            tables: [
                { name: 'EQUI', german: 'Equipment', english: 'Equipment Master', description: 'Equipment master records. Key: EQUNR.', keyFields: ['EQUNR'], commonFields: ['EQKTX (description)', 'TPLNR (functional location)', 'SWERK (maintenance plant)'] },
                { name: 'AUFK', german: 'Auftrag Kopf', english: 'Order Master (PM/CO)', description: 'Order master data for PM and internal orders. Key: AUFNR.', keyFields: ['AUFNR'], commonFields: ['KTEXT (description)', 'AUART (order type)', 'AUTYP (order category)'] },
            ],
        },
    ],

    /**
     * Common business queries that agents can use as templates.
     * These map natural language intents to OData/SQL patterns.
     */
    queryTemplates: [
        { intent: 'open sales orders', odata: 'A_SalesOrder?$filter=OverallSDProcessStatus ne \'C\'&$select=SalesOrder,SoldToParty,NetAmount,SalesOrderDate&$top=50', sql: 'SELECT VBELN, KUNNR, NETWR, ERDAT FROM VBAK WHERE GBSTK != \'C\' ORDER BY ERDAT DESC LIMIT 50' },
        { intent: 'overdue invoices', odata: 'A_BillingDocument?$filter=BillingDocumentDate lt datetime\'{{30_DAYS_AGO}}\'&$top=50', sql: 'SELECT b.VBELN, b.KUNAG, b.NETWR, b.FKDAT FROM VBRK b LEFT JOIN BSID i ON i.VBELN = b.VBELN WHERE i.AUGDT IS NULL AND b.FKDAT < CURRENT_DATE - 30' },
        { intent: 'low stock materials', odata: 'A_MaterialStock?$filter=MatlStkQtyInMatlBaseUnit lt 10&$select=Material,Plant,StorageLocation,MatlStkQtyInMatlBaseUnit', sql: 'SELECT m.MATNR, m.WERKS, m.LGORT, m.LABST FROM MARD m WHERE m.LABST < 10 AND m.LABST > 0 ORDER BY m.LABST ASC' },
        { intent: 'purchase orders this month', odata: 'A_PurchaseOrder?$filter=PurchaseOrderDate ge datetime\'{{MONTH_START}}\'&$select=PurchaseOrder,Supplier,NetPriceAmount,PurchaseOrderDate&$orderby=PurchaseOrderDate desc', sql: 'SELECT EBELN, LIFNR, RLWRT, BEDAT FROM EKKO WHERE BEDAT >= DATE_TRUNC(\'month\', CURRENT_DATE) ORDER BY BEDAT DESC' },
        { intent: 'customer list', odata: 'A_BusinessPartner?$filter=BusinessPartnerCategory eq \'1\'&$select=BusinessPartner,BusinessPartnerFullName,Country,CityName&$top=100', sql: 'SELECT KUNNR, NAME1, LAND1, ORT01 FROM KNA1 ORDER BY NAME1 LIMIT 100' },
        { intent: 'vendor list', odata: 'A_Supplier?$select=Supplier,SupplierName,Country,CityName&$top=100', sql: 'SELECT LIFNR, NAME1, LAND1, ORT01 FROM LFA1 ORDER BY NAME1 LIMIT 100' },
        { intent: 'production orders in progress', odata: 'A_ProductionOrder?$filter=MfgOrderPlannedStartDate ge datetime\'{{7_DAYS_AGO}}\'&$select=ManufacturingOrder,Material,MfgOrderPlannedTotalQty,MfgOrderPlannedStartDate', sql: 'SELECT AUFNR, PLNBEZ, GAMNG, GSTRP FROM AFKO WHERE GSTRP >= CURRENT_DATE - 7 ORDER BY GSTRP DESC' },
        { intent: 'cost center expenses', odata: null, sql: 'SELECT k.KOSTL, k.KTEXT, SUM(c.WKGBTR) as total FROM CSKS k JOIN COEP c ON c.OBJNR = CONCAT(\'KS\', k.KOSTL) WHERE c.GJAHR = EXTRACT(YEAR FROM CURRENT_DATE) GROUP BY k.KOSTL, k.KTEXT ORDER BY total DESC' },
    ],
}

/**
 * Get the SAP system prompt guidance text for injection into agent context.
 */
export function getSapSystemPromptGuidance(): string {
    return SAP_KNOWLEDGE_PACK.systemPromptGuidance
}

/**
 * Get all SAP table documents formatted for knowledge base ingestion.
 * Each returned document is suitable for embedding and vector storage.
 */
export function getSapTableDocuments(): Array<{ title: string; content: string; module: string }> {
    const docs: Array<{ title: string; content: string; module: string }> = []

    for (const moduleGroup of SAP_KNOWLEDGE_PACK.tableGlossary) {
        for (const table of moduleGroup.tables) {
            const fields = table.commonFields.join(', ')
            const keys = table.keyFields.join(', ')
            docs.push({
                title: `SAP ${table.name} — ${table.english}`,
                content: `SAP Table: ${table.name}\nGerman: ${table.german}\nEnglish: ${table.english}\nModule: ${moduleGroup.module} (${moduleGroup.moduleName})\nDescription: ${table.description}\nKey Fields: ${keys}\nCommon Fields: ${fields}`,
                module: moduleGroup.module,
            })
        }
    }

    return docs
}
