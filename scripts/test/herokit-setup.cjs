// LOCAL FIXTURES ONLY (hero kit): gives the Solutions offerings photographs and the company story a photograph and milestones,
// so the photo and timeline layouts can be inspected. Everything is labelled FIXTURE and exists only in the local test database.
// Run after seed-rich.cjs. `node herokit-setup.cjs reset` removes them again (the text-led / no-photo states).
const { sql } = require("./lib-fixtures.cjs");
const { merge } = require("./lib-phase5.cjs");
const reset = process.argv[2] === "reset";
const id = (k) => sql(`select id from media_assets where id like 'fixture-${k}-%' limit 1`);
const s1 = id("s1"), s3 = id("s3"), s5 = id("s5");
merge("solution", "events-exhibitions-and-activations", { media: reset ? [] : [s1, s5, s3], benefits: reset ? [] : ["FIXTURE offer: stands and roadshows", "FIXTURE offer: live content"] });
merge("solution", "experience-centres-and-permanent-installations", { media: reset ? [] : [s3] });
merge("company_section", "story", { photo: reset ? "" : s1, steps: reset ? [] : [{ title: "FIXTURE 2001", body: "Fixture milestone text. Not a real date or event." }, { title: "FIXTURE phrase", body: "Fixture milestone text two." }] });
console.log(reset ? "hero kit fixtures removed" : "hero kit fixtures loaded");
