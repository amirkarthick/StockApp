const companyNames: Record<string, string> = {
  AAPL: "Apple Inc.",
  MSFT: "Microsoft Corporation",
  NVDA: "NVIDIA Corporation",
  AMZN: "Amazon.com, Inc.",
  GOOGL: "Alphabet Inc.",
  META: "Meta Platforms, Inc.",
  AVGO: "Broadcom Inc.",
  TSLA: "Tesla, Inc.",
  "BRK.B": "Berkshire Hathaway Inc.",
  JPM: "JPMorgan Chase & Co.",
  LLY: "Eli Lilly and Company",
  WMT: "Walmart Inc.",
  ORCL: "Oracle Corporation",
  XOM: "Exxon Mobil Corporation",
  V: "Visa Inc.",
  MA: "Mastercard Incorporated",
  COST: "Costco Wholesale Corporation",
  HD: "The Home Depot, Inc.",
  PG: "The Procter & Gamble Company",
  JNJ: "Johnson & Johnson",
  ABBV: "AbbVie Inc.",
  CRM: "Salesforce, Inc.",
  AMD: "Advanced Micro Devices, Inc.",
  ADBE: "Adobe Inc.",
  NFLX: "Netflix, Inc.",
  GE: "GE Aerospace",
  KO: "The Coca-Cola Company",
  PEP: "PepsiCo, Inc.",
  CSCO: "Cisco Systems, Inc.",
  UNH: "UnitedHealth Group Incorporated",
  QCOM: "Qualcomm Incorporated",
  INTC: "Intel Corporation",
  GS: "The Goldman Sachs Group, Inc.",
  BA: "The Boeing Company",
  CVX: "Chevron Corporation",
  MRK: "Merck & Co., Inc.",
  IBM: "International Business Machines Corporation",
  MCD: "McDonald's Corporation",
  CAT: "Caterpillar Inc.",
};

export function getCompanyName(ticker: string): string | undefined {
  const normalizedTicker = ticker.trim().toUpperCase();
  return Object.hasOwn(companyNames, normalizedTicker)
    ? companyNames[normalizedTicker]
    : undefined;
}
