# Contributing

Start with a failing test or an incident input. Keep synthetic data anonymous. For a language change, update both interpreters, the PPL contract and conformance vectors. Include a reason for any expected change to rounding or time semantics.

Run the README test sequence, then use `mvn spotless:apply` at the root and `npx prettier --write src tests *.ts` in web to normalize formatting. Include screenshots at desktop and mobile sizes for interaction changes. Never include environment files, operator credentials or real receipt data in pull requests.
