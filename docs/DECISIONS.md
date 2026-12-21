# Design decisions

Decisions agreed for the RFI Student Portfolio, newest first. Update this file
when a decision changes.

## December 2026

- **One staff role.** Course convenors are the same people as staff. Staff
  invite students and guests, confirm Adapted and Led method levels, and will
  set capstone settings per course. There is no separate convenor role.
- **Capstone settings stay open.** Capstone length, who assesses, which
  capacities apply and similar choices are set by the course convenor for each
  course, not fixed in code. The capstone is one mode inside the portfolio.
- **Invitation-only access.** Only RFI students use the portfolio, and nobody
  signs themselves up. Staff invite students and guests by email. Guests see
  the Toolkit library only, never student work.
- **Unreviewed Toolkit methods are shown** in the library.
- **Collective Noticing** maps to the Indigenous Knowledges, Relational Ethics
  and Social Equity domain.
- **Toolkit library inside the portfolio.** Students, staff and guests use one
  sign-in. While Airtable and the portfolio run side by side, Airtable is the
  master copy of method content and the sync is one way (Airtable to
  portfolio). No student data goes to Airtable. Later, editing moves into the
  platform, invited guests can contribute methods, and Airtable retires.
- **Method mastery: four levels.** Encountered, Practised, Adapted, Led.
  Students set the first two. Adapted and Led need a request with linked
  journal entries, confirmed by staff, who see only those entries and only
  while the request is open.
- **Course portfolio first.** The portfolio holds work from all RFI courses.
  Students choose what they put forward for assessment, and track progress
  against the Regenerative Futures Toolkit. The capstone challenge workflow
  from the November spec becomes one mode inside it.

## November 2026

- **Fix sharing first.** Remove broad read access, make every share link
  expire, and give assessors a narrow token lookup (see the access-rules
  migration).
