import { HtmlBasePlugin } from "@11ty/eleventy";

export default function (eleventyConfig) {
  // Zet bij een build met --pathprefix (testadres op github.io) het voorvoegsel voor alle
  // interne links. Op zvdelek.nl zelf is er geen voorvoegsel en verandert er niets.
  eleventyConfig.addPlugin(HtmlBasePlugin);

  eleventyConfig.addPassthroughCopy("src/css");
  eleventyConfig.addPassthroughCopy("src/img");
  eleventyConfig.addPassthroughCopy("src/docs");
  eleventyConfig.addPassthroughCopy("src/js");
  // Favicon: het clublogo, zelfde als zvdelek.nl en de dienstentool.
  for (const f of ["favicon.ico", "favicon-32.png", "favicon-192.png", "apple-touch-icon.png"]) eleventyConfig.addPassthroughCopy({ [`src/${f}`]: f });
  // Bootstrap komt uit npm en wordt meegekopieerd; geen externe CDN nodig.
  eleventyConfig.addPassthroughCopy({
    "node_modules/bootstrap/dist/css/bootstrap.min.css": "vendor/bootstrap.min.css",
    "node_modules/bootstrap/dist/js/bootstrap.bundle.min.js": "vendor/bootstrap.bundle.min.js",
  });
  eleventyConfig.addFilter("jaar", () => new Date().getFullYear());
  return {
    dir: { input: "src", output: "_site" },
    markdownTemplateEngine: "njk",
    htmlTemplateEngine: "njk",
  };
}
