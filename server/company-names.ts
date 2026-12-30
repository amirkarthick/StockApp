export interface CompanyInfo {
  name: string;
  sector: string;
  aliases: string[];
}

const companyMetadata: Record<string, CompanyInfo> = {
  AAPL: { name: "Apple Inc.", sector: "Technology", aliases: ["apple", "iphone", "ipad", "macbook", "tim cook"] },
  MSFT: { name: "Microsoft Corporation", sector: "Technology", aliases: ["microsoft", "azure", "windows", "copilot", "satya nadella"] },
  NVDA: { name: "NVIDIA Corporation", sector: "Semiconductors", aliases: ["nvidia", "geforce", "blackwell", "jensen huang"] },
  AMZN: { name: "Amazon.com, Inc.", sector: "Consumer", aliases: ["amazon", "aws", "prime video", "andy jassy"] },
  GOOGL: { name: "Alphabet Inc.", sector: "Technology", aliases: ["alphabet", "google", "youtube", "waymo", "gemini", "sundar pichai"] },
  META: { name: "Meta Platforms, Inc.", sector: "Technology", aliases: ["meta platforms", "meta", "facebook", "instagram", "whatsapp", "zuckerberg"] },
  AVGO: { name: "Broadcom Inc.", sector: "Semiconductors", aliases: ["broadcom", "vmware", "hock tan"] },
  TSLA: { name: "Tesla, Inc.", sector: "Consumer", aliases: ["tesla", "cybertruck", "model y", "model 3", "elon musk"] },
  "BRK.B": { name: "Berkshire Hathaway Inc.", sector: "Financials", aliases: ["berkshire", "warren buffett", "greg abel"] },
  JPM: { name: "JPMorgan Chase & Co.", sector: "Financials", aliases: ["jpmorgan", "jp morgan", "chase", "jamie dimon"] },
  LLY: { name: "Eli Lilly and Company", sector: "Healthcare", aliases: ["eli lilly", "lilly", "mounjaro", "zepbound"] },
  WMT: { name: "Walmart Inc.", sector: "Consumer", aliases: ["walmart", "sam's club"] },
  ORCL: { name: "Oracle Corporation", sector: "Technology", aliases: ["oracle", "larry ellison", "oci"] },
  XOM: { name: "Exxon Mobil Corporation", sector: "Energy", aliases: ["exxon", "exxonmobil", "exxon mobil"] },
  V: { name: "Visa Inc.", sector: "Financials", aliases: ["visa"] },
  MA: { name: "Mastercard Incorporated", sector: "Financials", aliases: ["mastercard"] },
  COST: { name: "Costco Wholesale Corporation", sector: "Consumer", aliases: ["costco"] },
  HD: { name: "The Home Depot, Inc.", sector: "Consumer", aliases: ["home depot"] },
  PG: { name: "The Procter & Gamble Company", sector: "Consumer", aliases: ["procter & gamble", "procter and gamble", "p&g"] },
  JNJ: { name: "Johnson & Johnson", sector: "Healthcare", aliases: ["johnson & johnson", "johnson and johnson", "j&j"] },
  ABBV: { name: "AbbVie Inc.", sector: "Healthcare", aliases: ["abbvie", "humira", "skyrizi", "rinvoq"] },
  CRM: { name: "Salesforce, Inc.", sector: "Technology", aliases: ["salesforce", "marc benioff", "agentforce", "slack"] },
  AMD: { name: "Advanced Micro Devices, Inc.", sector: "Semiconductors", aliases: ["amd", "advanced micro devices", "ryzen", "epyc", "lisa su"] },
  ADBE: { name: "Adobe Inc.", sector: "Technology", aliases: ["adobe", "photoshop", "creative cloud", "firefly"] },
  NFLX: { name: "Netflix, Inc.", sector: "Media", aliases: ["netflix"] },
  GE: { name: "GE Aerospace", sector: "Industrials", aliases: ["ge aerospace", "general electric"] },
  KO: { name: "The Coca-Cola Company", sector: "Consumer", aliases: ["coca-cola", "coca cola", "coke"] },
  PEP: { name: "PepsiCo, Inc.", sector: "Consumer", aliases: ["pepsico", "pepsi", "frito-lay", "gatorade"] },
  CSCO: { name: "Cisco Systems, Inc.", sector: "Technology", aliases: ["cisco", "splunk"] },
  UNH: { name: "UnitedHealth Group Incorporated", sector: "Healthcare", aliases: ["unitedhealth", "unitedhealthcare", "optum"] },
  QCOM: { name: "Qualcomm Incorporated", sector: "Semiconductors", aliases: ["qualcomm", "snapdragon"] },
  INTC: { name: "Intel Corporation", sector: "Semiconductors", aliases: ["intel", "xeon", "foundry"] },
  GS: { name: "The Goldman Sachs Group, Inc.", sector: "Financials", aliases: ["goldman sachs", "goldman"] },
  BA: { name: "The Boeing Company", sector: "Industrials", aliases: ["boeing", "737 max", "787", "dreamliner"] },
  CVX: { name: "Chevron Corporation", sector: "Energy", aliases: ["chevron"] },
  MRK: { name: "Merck & Co., Inc.", sector: "Healthcare", aliases: ["merck", "keytruda"] },
  IBM: { name: "International Business Machines Corporation", sector: "Technology", aliases: ["ibm", "watsonx", "red hat"] },
  MCD: { name: "McDonald's Corporation", sector: "Consumer", aliases: ["mcdonald's", "mcdonalds"] },
  CAT: { name: "Caterpillar Inc.", sector: "Industrials", aliases: ["caterpillar"] },
  PLTR: { name: "Palantir Technologies Inc.", sector: "Technology", aliases: ["palantir", "alex karp"] },
  UBER: { name: "Uber Technologies, Inc.", sector: "Consumer", aliases: ["uber", "uber eats"] },
  PANW: { name: "Palo Alto Networks, Inc.", sector: "Technology", aliases: ["palo alto networks"] },
  CRWD: { name: "CrowdStrike Holdings, Inc.", sector: "Technology", aliases: ["crowdstrike"] },
  NOW: { name: "ServiceNow, Inc.", sector: "Technology", aliases: ["servicenow"] },
  INTU: { name: "Intuit Inc.", sector: "Technology", aliases: ["intuit", "turbotax", "quickbooks"] },
  SHOP: { name: "Shopify Inc.", sector: "Technology", aliases: ["shopify"] },
  COIN: { name: "Coinbase Global, Inc.", sector: "Financials", aliases: ["coinbase"] },
  BKNG: { name: "Booking Holdings Inc.", sector: "Consumer", aliases: ["booking holdings", "booking.com", "priceline"] },
  TXN: { name: "Texas Instruments Incorporated", sector: "Semiconductors", aliases: ["texas instruments"] },
  MU: { name: "Micron Technology, Inc.", sector: "Semiconductors", aliases: ["micron"] },
  AMAT: { name: "Applied Materials, Inc.", sector: "Semiconductors", aliases: ["applied materials"] },
  LRCX: { name: "Lam Research Corporation", sector: "Semiconductors", aliases: ["lam research"] },
  LIN: { name: "Linde plc", sector: "Industrials", aliases: ["linde"] },
  HON: { name: "Honeywell International Inc.", sector: "Industrials", aliases: ["honeywell"] },
  LOW: { name: "Lowe's Companies, Inc.", sector: "Consumer", aliases: ["lowe's", "lowes"] },
  TMO: { name: "Thermo Fisher Scientific Inc.", sector: "Healthcare", aliases: ["thermo fisher"] },
  DHR: { name: "Danaher Corporation", sector: "Healthcare", aliases: ["danaher"] },
  PFE: { name: "Pfizer Inc.", sector: "Healthcare", aliases: ["pfizer"] },
  AMGN: { name: "Amgen Inc.", sector: "Healthcare", aliases: ["amgen"] },
  NEE: { name: "NextEra Energy, Inc.", sector: "Energy", aliases: ["nextera"] },
};

export function getCompanyName(ticker: string): string | undefined {
  const normalizedTicker = ticker.trim().toUpperCase();
  return Object.hasOwn(companyMetadata, normalizedTicker)
    ? companyMetadata[normalizedTicker].name
    : undefined;
}

export function getCompanySector(ticker: string): string {
  const normalizedTicker = ticker.trim().toUpperCase();
  return Object.hasOwn(companyMetadata, normalizedTicker)
    ? companyMetadata[normalizedTicker].sector
    : "Other";
}

export function getCompanyAliases(ticker: string): string[] {
  const normalizedTicker = ticker.trim().toUpperCase();
  return Object.hasOwn(companyMetadata, normalizedTicker)
    ? companyMetadata[normalizedTicker].aliases
    : [];
}

export function getAllUniverseTickers(): string[] {
  return Object.keys(companyMetadata);
}

export function getAllSectors(): string[] {
  return [...new Set(Object.values(companyMetadata).map((item) => item.sector))].sort();
}

const SECTOR_ETF_MAP: Record<string, string> = {
  Technology: "XLK",
  Semiconductors: "SMH",
  Financials: "XLF",
  Healthcare: "XLV",
  Consumer: "XLY",
  Energy: "XLE",
  Industrials: "XLI",
  Media: "XLC",
};

export function getSectorEtf(sector: string): string | undefined {
  return Object.hasOwn(SECTOR_ETF_MAP, sector)
    ? SECTOR_ETF_MAP[sector]
    : undefined;
}

export function getAllSectorEtfs(): string[] {
  return [...new Set(Object.values(SECTOR_ETF_MAP))];
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Checks whether an article headline or summary directly references the ticker
 * or one of the company's known names/aliases.
 */
export function articleMatchesTicker(
  ticker: string,
  headline: string,
  summary = "",
): boolean {
  const normalizedTicker = ticker.trim().toUpperCase();
  const combined = `${headline} ${summary}`;
  const lower = combined.toLowerCase();

  // Direct ticker match (word-bounded, case-sensitive or $TICKER)
  const escapedTicker = escapeRegExp(normalizedTicker);
  // Avoid matching single-letter tickers like "V" on random lowercase words
  if (normalizedTicker.length <= 2) {
    const shortRegex = new RegExp(`(?:\\$${escapedTicker}\\b|\\(${escapedTicker}\\)|\\b${escapedTicker}\\b)`);
    if (shortRegex.test(combined)) return true;
  } else {
    const tickerRegex = new RegExp(`\\b${escapedTicker}\\b`, "i");
    if (tickerRegex.test(combined)) return true;
  }

  // Known company name / alias match
  const aliases = getCompanyAliases(normalizedTicker);
  for (const alias of aliases) {
    const aliasRegex = new RegExp(`\\b${escapeRegExp(alias)}\\b`, "i");
    if (aliasRegex.test(lower)) return true;
  }

  // Fallback for unknown tickers not in metadata: require explicit ticker match
  if (!Object.hasOwn(companyMetadata, normalizedTicker)) {
    const fallbackRegex = new RegExp(`\\b${escapedTicker}\\b`);
    return fallbackRegex.test(combined);
  }

  return false;
}
