# CK Online reel content rules

These rules go into the script-generation prompt, and n8n checks them again before a draft
goes for approval. A draft that breaks a rule is sent back for regeneration and never published.

1. **No talk about money.** No fees, charges, prices, costs, "free", "मुफ्त", "खर्च", "पैसे",
   "फीस", "शुल्क", "रुपये", "₹", "चार्ज", "कीमत", "लागत", "सस्ता", "महंगा". This covers government fees too.
   (Owner's instruction, 6 Dec 2026.)
2. **Only verified facts.** Every claim about a scheme, eligibility, documents, deadlines or process
   must come from an official government source. The source URL and check date are saved with the draft.
   If a claim can't be verified, it is left out or flagged for human review.
3. **No invented requirements.** If the source doesn't say it, the reel doesn't say it.
4. **Official channels only.** When pointing to an application site, use the official .gov.in / .nic.in address.
5. **Language.** Simple spoken Hindi in Devanagari. English only for proper nouns and web addresses.
6. **Length.** 30–60 seconds of narration: hook (1 line) → 3–5 short fact scenes → closing.
7. **Closing line (fixed):** "ऐसी ही उपयोगी जानकारी के लिए CK Online सेंटर, मैनपुर से जुड़े रहें।"
8. **Branding.** The owner's logo (top-left), the CK Online presenter character in the first and last scenes.
9. **Human approval.** Nothing is published without the owner's approval unless auto-publish is
   switched on explicitly.

## Banned-word check (used by n8n)

```
मुफ्त|मुफ़्त|फ्री|free|खर्च|खर्चा|पैसा|पैसे|फीस|शुल्क|रुपय|रुपए|₹|चार्ज|charge|कीमत|लागत|सस्त|महंग|price|cost|fee
```
