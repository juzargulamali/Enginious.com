import test from "node:test";
import assert from "node:assert/strict";
import { stockEvidence, stockReview, type StockInput } from "./media-stock.ts";

const real = (o: StockInput) => ({ kind: "scene", status: "real", licence: null, source_url: null, credit: null, original_name: null, ...o });

test("stock check: the asset's own licence, source or credit naming a stock library is field evidence", () => {
  const cases: [StockInput, string, string][] = [
    [{ licence: "Unsplash License" }, "licence", "Unsplash"],
    [{ licence: "Shutterstock standard licence, image 123456" }, "licence", "Shutterstock"],
    [{ source_url: "https://www.istockphoto.com/photo/led-wall-gm123" }, "source", "iStock"],
    [{ source_url: "https://stock.adobe.com/images/abc/123" }, "source", "Adobe Stock"],
    [{ source_url: "https://www.pexels.com/photo/1234/" }, "source", "Pexels"],
    [{ credit: "Photo: Jane Doe / Getty Images" }, "credit", "Getty Images"],
    [{ credit: "Depositphotos" }, "credit", "Depositphotos"],
    [{ licence: "Freepik premium" }, "licence", "Freepik"],
    [{ licence: "123RF royalty-free" }, "licence", "123RF"],
    [{ credit: "Alamy Stock Photo" }, "credit", "Alamy"],
    [{ credit: "dreamstime.com" }, "credit", "Dreamstime"],
    [{ licence: "Royalty-free stock image, extended licence" }, "licence", "stock"],
  ];
  for (const [fields, kind, library] of cases) {
    const r = stockReview(real(fields));
    assert.ok(r, JSON.stringify(fields));
    assert.deepEqual([r.evidence[0].kind, r.evidence[0].strength, r.evidence[0].library], [kind, "field", library], JSON.stringify(fields));
    assert.equal(r.filenameOnly, false);
    assert.equal(r.basis, "Licence, source or credit");
    assert.doesNotMatch(r.summary, /filename hint only/i);
  }
});

test("stock check: a file name is a hint, and is labelled as a filename hint only", () => {
  for (const [name, library] of [["shutterstock_1234567890.jpg", "Shutterstock"], ["iStock-1183245721.jpg", "iStock"], ["GettyImages-1166085712.jpg", "Getty Images"], ["AdobeStock_301234567.jpeg", "Adobe Stock"], ["depositphotos_12345_xl.jpg", "Depositphotos"],
    ["jane-doe-aBcD123-unsplash.jpg", "Unsplash"], ["pexels-photo-1181406.jpeg", "Pexels"], ["freepik__office.png", "Freepik"], ["123rf_55512.jpg", "123RF"], ["dreamstime_xl_1234.jpg", "Dreamstime"], ["alamy-2ABC123.jpg", "Alamy"],
    ["office-stock-01.jpg", "stock"], ["Stock_photo_meeting.png", "stock"], ["stock.jpg", "stock"]]) {
    const r = stockReview(real({ original_name: name }));
    assert.ok(r, name);
    assert.deepEqual([r.evidence.length, r.evidence[0].kind, r.evidence[0].strength, r.evidence[0].library], [1, "filename", "filename", library], name);
    assert.equal(r.filenameOnly, true, name);
    assert.equal(r.basis, "Filename hint only");
    assert.match(r.summary, /^Filename hint only: the uploaded file's name contains /, name);
  }
});

test("stock check: ordinary names and details are not hits", () => {
  for (const o of [{ original_name: "DSC_0042.jpg" }, { original_name: "stockholm-arena-install.jpg" }, { original_name: "livestock-show-stand.jpg" }, { original_name: "restocking.png" }, { original_name: "calamy-hall.jpg" }, { original_name: "getty-museum-visit.jpg" },
    { licence: "Supplied by Enginious" }, { licence: "Own photograph, not a stock photo" }, { licence: "No stock imagery: shot on site by the client" }, { credit: "Enginious / A. Khan" }, { credit: "J. Paul Getty Museum" }, { source_url: "https://enginious.com/work/stock-exchange-wall" },
    { licence: "", credit: "  ", source_url: "", original_name: "" }, {}]) {
    assert.deepEqual(stockEvidence(real(o)), [], JSON.stringify(o));
    assert.equal(stockReview(real(o)), null, JSON.stringify(o));
  }
});

test("stock check: only images marked real are reported; nothing else is ever touched", () => {
  const hit = { licence: "Unsplash License", original_name: "x-unsplash.jpg" };
  for (const status of ["stock", "concept", "preview-portrait", "fictional-portrait", "", null]) assert.equal(stockReview({ ...real(hit), status }), null, String(status));
  assert.equal(stockReview({ ...real(hit), kind: "document" }), null);
  const input = Object.freeze(real(hit));
  const r = stockReview(input)!; // frozen: the check cannot reclassify the asset
  assert.equal(input.status, "real");
  assert.deepEqual(r.evidence.map((e) => e.strength), ["field", "filename"], "field evidence comes first; the filename is listed as well");
  assert.equal(r.filenameOnly, false);
});
