v2.6.0 — Gmail quota planned ahead

### Features
- **Gmail quota planned ahead**: Google gives each Gmail account a limit per minute, and until now MyHomeLab only slowed down after Gmail refused. Now every request first counts against that limit, spread evenly over the minute, so the limit is not reached. What you do in Email (opening, reading, archiving, sending) always goes first; email rules, the minute-by-minute updates and the assistant come next; the first copy of your email only uses what is left, so it never gets in your way. MyHomeLab uses only half of each account's limit, leaving the other half to anything else connected to the same accounts. If Gmail still refuses, the copy waits three minutes and everything else one minute, while Email carries on.
