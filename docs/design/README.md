# From checkout editor to incident replay

[Original interface](../lab.png) · [Desktop](desktop.png) · [Laptop](laptop.png) · [Tablet](tablet.png) · [Phone](phone.png)

The original first screen asked readers to interpret PPL before they knew what to investigate. The reconstructed path starts with the discount difference. Discovery shows why the failure occurs. Investigate lets a visitor edit baskets and compare receipts. Engineering exposes the compiler, execution model, deployment paths and source.

## Composition review

| Rendered alternative | What a visitor sees first | Decision |
|---|---|---|
| [A · Side-by-side inspection](A.png) | Rule and comparison on the left, products on the right | The split separates the action from the objects it changes. The product images feel secondary. |
| [B · Printed receipt](B.png) | Editorial headline with a tilted receipt | Recognizable retail context, but attention settles on totals. The cause is harder to follow. |
| [C · Full-width inspection stage](C.png) | One large basket beneath the two discounts | Selected. Products, comparison and controls share one visual path and stay visible as the witness shrinks. |

The second design pass balanced the tablet headline, moved the correction and rupee consequence into the stage, kept removed items in context, tightened short-screen spacing and replaced abstract product codes with names. The primary action is exercised at five viewport sizes. Keyboard playback, manual steps and reduced motion are covered in Playwright. These are engineering checks, not measured comprehension results from a user study.

[![The engine removes soap without clearing the error](playing.png)](https://arawal123.github.io/promoproof/#lab)

## Evidence audit

The initial comparison runs the actual fixture. Discovery first probes single units and quantity changes, then broadens its search. The player consumes a subset of real observations. Counts exclude reduction probes and replay frames. Search duration is elapsed browser time measured around the search call. The corrected test includes repricing the witness. The two measurements vary by device.

[Reduced witness](found.png) · [Corrected run](corrected.png) · [Event producer](../../web/src/search.ts) · [Pricing engine](../../web/src/engine.ts) · [Motion timeline](../../web/src/motion.ts)

Each illustrated quantity comes from a candidate or a reduction attempt. Removing membership changes the condition and caption without moving a product. A remaining item is needed only relative to this witness, rule set and reduction order. Red denotes a measured gap. Green on the comparison denotes equal discounts for that basket. A business limit can still fail when two amounts match. The engine test independently reprices every recorded basket in the supplied pricing incidents. The source and reference used in those cases have paired rule names.

## Reproduce the incidents

Select each incident in [the atlas](https://arawal123.github.io/promoproof/#incidents). For the first four, run discovery, inspect the decisions, compare the witness and test the corrected version. The last two use Reconcile receipts. Data is synthetic.

| Input | Expected and observed | Evidence and correction |
|---|---|---|
| [Midnight Mango](../../scenarios/1.json) | At 00:30 IST two mangoes should earn ₹45. The UTC opening gives zero. | Replay at 05:30 IST and compare. Express the midnight boundary with +05:30. |
| [Loyalty Double Dip](../../scenarios/2.json) | ₹298 care basket. The intended ₹20 becomes ₹47.80 with the extra member discount. | Inspect the 10% calculation on ₹278. Use one exclusive group. |
| [Cheapest-Item Paradox](../../scenarios/3.json) | A free sample takes the place of the ₹69 soap. | Remove SAMPLE before counting and choosing the cheapest unit. |
| [Barcode Doppelgänger](../../scenarios/4.json) | Two mini packs and one full-size mango accidentally earn ₹49. | Change the broad FRUIT selector to MANGO in both expressions. |
| [Delivery retry](../../scenarios/5.json) | Two deliveries share one ID. The second is flagged as a duplicate. | Reconcile the sample. For durable deduplication run scripts/smoke.sh. There is no payment gateway. |
| [Invisible Price Revision](../../scenarios/6.json) | Current-book total ₹306 versus ₹270 historically. | Inspect the historical lookup at the December purchase instant. Book v1 supplies the original price. |

Regression coverage lives in VectorsTest, CheckoutIntegrationTest, WorkerRecoveryTest, engine.test.ts and lab.spec.ts. The two receipt incidents exercise different logic from policy reduction.
