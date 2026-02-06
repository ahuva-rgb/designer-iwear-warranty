const fetch = require("node-fetch");
const cheerio = require("cheerio");

const SEARCH_TERM = "ray ban sunglasses for women";

// Rotate through realistic user agents to reduce chance of being blocked
const USER_AGENTS = [
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:121.0) Gecko/20100101 Firefox/121.0",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Safari/605.1.15",
];

function getRandomUserAgent() {
  return USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)];
}

async function scrapeAmazonASINs(searchTerm) {
  const searchUrl = `https://www.amazon.com/s?k=${encodeURIComponent(searchTerm)}`;

  console.log(`Searching Amazon for: "${searchTerm}"`);
  console.log(`URL: ${searchUrl}\n`);

  const headers = {
    "User-Agent": getRandomUserAgent(),
    Accept:
      "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
    "Accept-Encoding": "gzip, deflate, br",
    Connection: "keep-alive",
    "Upgrade-Insecure-Requests": "1",
    "Sec-Fetch-Dest": "document",
    "Sec-Fetch-Mode": "navigate",
    "Sec-Fetch-Site": "none",
    "Sec-Fetch-User": "?1",
    "Cache-Control": "max-age=0",
  };

  let response;
  const MAX_RETRIES = 3;

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      response = await fetch(searchUrl, {
        headers,
        redirect: "follow",
        timeout: 15000,
      });

      if (response.ok) break;

      console.error(
        `Attempt ${attempt}/${MAX_RETRIES} — HTTP ${response.status}`
      );
      if (attempt < MAX_RETRIES) {
        const delay = attempt * 2000;
        console.log(`Retrying in ${delay / 1000}s...`);
        await new Promise((r) => setTimeout(r, delay));
        headers["User-Agent"] = getRandomUserAgent();
      }
    } catch (err) {
      console.error(`Attempt ${attempt}/${MAX_RETRIES} — ${err.message}`);
      if (attempt === MAX_RETRIES) {
        console.error("All attempts failed.");
        process.exit(1);
      }
      const delay = attempt * 2000;
      console.log(`Retrying in ${delay / 1000}s...`);
      await new Promise((r) => setTimeout(r, delay));
    }
  }

  if (!response || !response.ok) {
    console.error(`Failed to fetch Amazon page: HTTP ${response?.status}`);
    process.exit(1);
  }

  const html = await response.text();
  const $ = cheerio.load(html);

  // Check for CAPTCHA page
  if (
    html.includes("captcha") ||
    html.includes("Type the characters you see in this image")
  ) {
    console.error(
      "Amazon returned a CAPTCHA page. Try again later or use a different network."
    );
    process.exit(1);
  }

  const results = [];

  // Amazon search results use data-component-type="s-search-result" with data-asin
  $('[data-component-type="s-search-result"]').each((i, el) => {
    const $el = $(el);
    const asin = $el.attr("data-asin");

    if (!asin || asin.trim() === "") return;

    // Extract product title
    const titleEl = $el.find("h2 a span").first();
    const title = titleEl.length ? titleEl.text().trim() : "N/A";

    // Extract price
    const priceWhole = $el.find(".a-price-whole").first();
    const priceFraction = $el.find(".a-price-fraction").first();
    let price = "N/A";
    if (priceWhole.length) {
      price = `$${priceWhole.text().trim()}${priceFraction.length ? priceFraction.text().trim() : ""}`;
    }

    // Check if sponsored
    const isSponsored =
      $el.find(".puis-label-popover-default").length > 0 ||
      $el.find('[data-component-type="sp-sponsored-result"]').length > 0 ||
      $el.text().toLowerCase().includes("sponsored");

    results.push({ asin, title, price, isSponsored });
  });

  if (results.length === 0) {
    console.error("No ASINs found. Amazon may have blocked the request or changed their page structure.");
    console.error("Try running the script again.");
    process.exit(1);
  }

  // Print detailed table
  console.log(`Found ${results.length} ASINs:\n`);
  console.log("=".repeat(100));
  console.log(
    `${"#".padEnd(5)} ${"ASIN".padEnd(14)} ${"Price".padEnd(12)} ${"Spons.".padEnd(8)} Title`
  );
  console.log("=".repeat(100));

  results.forEach((item, index) => {
    const num = `${index + 1}`.padEnd(5);
    const asin = item.asin.padEnd(14);
    const price = item.price.padEnd(12);
    const sponsored = (item.isSponsored ? "Yes" : "No").padEnd(8);
    const title =
      item.title.length > 58
        ? item.title.substring(0, 55) + "..."
        : item.title;
    console.log(`${num} ${asin} ${price} ${sponsored} ${title}`);
  });

  console.log("=".repeat(100));

  // Clean ASIN-only list
  console.log("\nASINs only (in order of appearance):");
  console.log("-".repeat(40));
  results.forEach((item, index) => {
    console.log(`${index + 1}. ${item.asin}`);
  });

  console.log(`\nTotal: ${results.length} products`);

  return results;
}

// Allow overriding the search term via CLI argument
const term = process.argv.slice(2).join(" ") || SEARCH_TERM;
scrapeAmazonASINs(term);
