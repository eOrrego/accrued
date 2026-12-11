# accrued on preprod

A transaction for each step of the cycle, on Cardano preprod. The scripts, addresses and policies of the deployment are in the [README](../README.md#deployed-on-preprod).

## The demo payroll

The employer launched the payroll, paid one period of 5 tADA to two addresses and claimed part of the first salary. [`off-chain/settings.json`](../off-chain/settings.json) holds this deployment.

| Step | Transaction |
|---|---|
| Launch: Settings and the `payslip` credential registration | [`4762a53532c5d7e35087eec443f6ff6914e4ab83fac386f53f1cce5bd284766a`](https://preprod.cardanoscan.io/transaction/4762a53532c5d7e35087eec443f6ff6914e4ab83fac386f53f1cce5bd284766a) |
| Payment of a period to two employees | [`bc97f38563b7a8a9873cfe4745ba92d96cf3b9bc5cae037b11ecf0288f0ab56f`](https://preprod.cardanoscan.io/transaction/bc97f38563b7a8a9873cfe4745ba92d96cf3b9bc5cae037b11ecf0288f0ab56f) |
| Partial claim with a payslip | [`2c1fd1961389fc7350088b69e742fa6a9e6d2af55841a25074dff3a2ea66ba2d`](https://preprod.cardanoscan.io/transaction/2c1fd1961389fc7350088b69e742fa6a9e6d2af55841a25074dff3a2ea66ba2d) |
| Payment of a 10-minute period to a Lace wallet | [`37ba72a6bc2197b5127450cc021a1f4ba69781251b843805dfc7bf438e95eab6`](https://preprod.cardanoscan.io/transaction/37ba72a6bc2197b5127450cc021a1f4ba69781251b843805dfc7bf438e95eab6) |
| Partial claim from the web app, signed with Lace | [`8530c1c261670acf685ea2cd674b88643bd84546e9a725b7d24f234d8ab42b64`](https://preprod.cardanoscan.io/transaction/8530c1c261670acf685ea2cd674b88643bd84546e9a725b7d24f234d8ab42b64) |
| Payment of a 30-day period of 500 ADA to a Lace wallet, the salary the landing page shows accruing | [`978e5ca24ed48d4eca3bd1bc2d430fc0c45255c750a812317de2ef8f2a49745f`](https://preprod.cardanoscan.io/transaction/978e5ca24ed48d4eca3bd1bc2d430fc0c45255c750a812317de2ef8f2a49745f) |

## A payroll created from the web app

A second payroll walked the [*Try it*](../README.md#try-it) path from the web app, with every transaction signed in Lace by a wallet other than the deployer's:

| Step | Transaction |
|---|---|
| Create the payroll: Settings and the `payslip` credential registration | [`58141251914bdb3075a75cdda6927ec70b3bd91b777237faa282e74910390a67`](https://preprod.cardanoscan.io/transaction/58141251914bdb3075a75cdda6927ec70b3bd91b777237faa282e74910390a67) |
| Pay a 2-minute period of 5 and 3 ADA | [`3bcc1c655ffda24ca01ce60034a364a6257429bf25b74dcaee2388f77c3e08cc`](https://preprod.cardanoscan.io/transaction/3bcc1c655ffda24ca01ce60034a364a6257429bf25b74dcaee2388f77c3e08cc) |
| Claim the 5 ADA salary with its payslip | [`41b51f582960956b88e164dec0b5c14ebdc11361525be2acbd13e4cb9ab08c4e`](https://preprod.cardanoscan.io/transaction/41b51f582960956b88e164dec0b5c14ebdc11361525be2acbd13e4cb9ab08c4e) |
| Recover the unclaimed 3 ADA after the claim window | [`c1794561ea5d41ecd07fd58b94a29fd6d96da5556b5b8113811a4b7b3884d3e9`](https://preprod.cardanoscan.io/transaction/c1794561ea5d41ecd07fd58b94a29fd6d96da5556b5b8113811a4b7b3884d3e9) |

## The market

The market ran on preprod from the web app too. An employee listed a payslip and a second Lace account bought it:

| Step | Transaction |
|---|---|
| Pay a 2-hour period of 10 ADA to the employee | [`6aebaf5d0e84a381c87fe13367c05307ac866b8cbf7aaeb62e0d827db60d03fc`](https://preprod.cardanoscan.io/transaction/6aebaf5d0e84a381c87fe13367c05307ac866b8cbf7aaeb62e0d827db60d03fc) |
| List a payslip for 9 ADA, and withdraw that listing | [`e3bb774dcd26db4f4153771f92e97724a25ec32fe0f66ae7910e5361a8a1a211`](https://preprod.cardanoscan.io/transaction/e3bb774dcd26db4f4153771f92e97724a25ec32fe0f66ae7910e5361a8a1a211), [`f18d6bdc8611bbd482b9c4337877bad9e79ab7c17d823f068d971215d90cc868`](https://preprod.cardanoscan.io/transaction/f18d6bdc8611bbd482b9c4337877bad9e79ab7c17d823f068d971215d90cc868) |
| List the 10 ADA payslip for 9 ADA | [`683bafbace5deb71dedb9567cbb5dfa42634e08e51f9276e5775c2f259d41066`](https://preprod.cardanoscan.io/transaction/683bafbace5deb71dedb9567cbb5dfa42634e08e51f9276e5775c2f259d41066) |
| Buy it from another account: the seller gets 8.91 ADA and the treasury 1.5 ADA, the lowest an output holds, for a 0.09 ADA fee | [`2f83d06927922a4fd33c66d4e5961598eb19528de2b4502062ab9ed9290e76f8`](https://preprod.cardanoscan.io/transaction/2f83d06927922a4fd33c66d4e5961598eb19528de2b4502062ab9ed9290e76f8) |
| The buyer claims 4.545833 ADA from the hosted demo, and the rest keeps accruing for the payslip | [`40856a362f10c91d5e8d9091dcd28989d02f5c2a5ed871b8ef0688c97113a9fc`](https://preprod.cardanoscan.io/transaction/40856a362f10c91d5e8d9091dcd28989d02f5c2a5ed871b8ef0688c97113a9fc) |
| Pay a 1-hour period of 5 ADA from the CLI through Demeter instead of Koios | [`8506a978dbbf486b9c7686cc0a543ca16100f44cffe7d3b7228d828eb927ac64`](https://preprod.cardanoscan.io/transaction/8506a978dbbf486b9c7686cc0a543ca16100f44cffe7d3b7228d828eb927ac64) |
