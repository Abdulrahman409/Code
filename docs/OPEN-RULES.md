# Rules still open before the pilot

Each item below waits for an official text or figure. Until it arrives the
app shows the item as pending or as an estimate, never as a confirmed
number. When a source arrives, record it here (title, issuer, date, the
article or table used) and then change the setting or the rule.

| # | Rule | What the app does now | What is needed | Where it goes in |
| - | ---- | --------------------- | -------------- | ---------------- |
| 1 | Vacant property fee: the base, the rate and the zones it applies in | Rate is an editable estimate per city, labelled "estimate" on every screen; base is market value | The executive regulations of the vacant property fee, as published | Settings > fees (rate, legal vacancy months); a change to the base means a code change |
| 2 | Vacant property fee: does a unit let night by night (short-term) count as in use? | Counts as in use, so the building is partly let, not vacant (our reading) | The same regulations: their definition of use or occupancy | A code change in src/lib/fees/vacant.ts if the reading is wrong |
| 3 | White land fee: how a co-owned plot counts toward the 5,000 m2 threshold | Co-owned plots show "co-ownership rule pending", no fee, left out of every total | White land fee regulations, Article 2(3) and Article 7(4), or an official answer on co-owned land | A code change in the white land calculation, then the pending status is removed |
| 4 | White land rates and threshold for Jeddah and Dammam | No values, so their plots show "no rates yet" | The official decision for each city: rate per priority category and the area threshold | Settings > fees, one set per city, with the date it takes effect |

## Sources received

None yet.
