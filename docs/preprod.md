# accrued on preprod

A transaction for each step of the cycle, on Cardano preprod. The scripts, addresses and policies of the deployment are in the [README](../README.md#deployed-on-preprod).

Four accounts of a test wallet ran the whole cycle twice, once in accruedTest and once in ADA: the employer, Ana, Bruno and an investor. Each run uses two payrolls. The one with a claim window of 7 days pays the salaries that are claimed and sold, and the one with a window of 2 minutes shows the recovery and the pause.

## Salaries in accruedTest

accruedTest is a token without value that the employer minted for this run. The payroll treats every token the same way, by its policy and name.

| Step | Transaction |
|---|---|
| Mint 10,000 accruedTest | [`877dd9cc186420d61b695924c29328e833450baa68903fe18f3c4199b376b87f`](https://preprod.cardanoscan.io/transaction/877dd9cc186420d61b695924c29328e833450baa68903fe18f3c4199b376b87f) |
| Launch: 7-day window | [`59e19fb36a084cd866f657595dbff92ac29247a6512c0ee481c95bd18eca06d8`](https://preprod.cardanoscan.io/transaction/59e19fb36a084cd866f657595dbff92ac29247a6512c0ee481c95bd18eca06d8) |
| Launch: 2-minute window | [`ad4494322a2418e62e3dbcf96d37ec611b0502c791e1359721f1a5c4c2896ba0`](https://preprod.cardanoscan.io/transaction/ad4494322a2418e62e3dbcf96d37ec611b0502c791e1359721f1a5c4c2896ba0) |
| Send 100 accruedTest to the investor | [`7ce8c992b40ed5ee9e2f6b7cf82c8fd15cc5ce0346871a92d038bce58b555bc0`](https://preprod.cardanoscan.io/transaction/7ce8c992b40ed5ee9e2f6b7cf82c8fd15cc5ce0346871a92d038bce58b555bc0) |
| Pay: Ana 50 and Bruno 20 accruedTest | [`aad6d65ec48441c702e7c2b9528b9b5336a6c3d545db794c4b0f36c347d3c64d`](https://preprod.cardanoscan.io/transaction/aad6d65ec48441c702e7c2b9528b9b5336a6c3d545db794c4b0f36c347d3c64d) |
| Pay: 5 accruedTest with a 2-minute window | [`1a8bc99efa1e6b6965d8b8ce783c5c06031769462cd2f3dce0ff7ca0cb2fc63c`](https://preprod.cardanoscan.io/transaction/1a8bc99efa1e6b6965d8b8ce783c5c06031769462cd2f3dce0ff7ca0cb2fc63c) |
| Claim: Bruno, part of 20 accruedTest | [`b413920873976eca9181583984dc95b66540f4b845f91ac869c706a518e188fa`](https://preprod.cardanoscan.io/transaction/b413920873976eca9181583984dc95b66540f4b845f91ac869c706a518e188fa) |
| List: Ana, 50 accruedTest for 48 | [`2904facf8ee89cb7ab3833ea13a2d004abb46ec257706e6fc50a36d6b63f67ab`](https://preprod.cardanoscan.io/transaction/2904facf8ee89cb7ab3833ea13a2d004abb46ec257706e6fc50a36d6b63f67ab) |
| Buy: the investor pays 48 accruedTest | [`34c61f992263c13961b3eafe856a19eff8c0dd09df77af47e5474b2fcaea900c`](https://preprod.cardanoscan.io/transaction/34c61f992263c13961b3eafe856a19eff8c0dd09df77af47e5474b2fcaea900c) |
| List: Bruno, a payslip with a 2-minute window | [`fb25b17b7468cc372d7f1e949611a24af17a4934663736039458742ee699bf04`](https://preprod.cardanoscan.io/transaction/fb25b17b7468cc372d7f1e949611a24af17a4934663736039458742ee699bf04) |
| Withdraw: Bruno takes the listing back | [`a789952af68cb4c103cdff411d2fdf30683b7a292aa6057fd878fcfe785c6a4c`](https://preprod.cardanoscan.io/transaction/a789952af68cb4c103cdff411d2fdf30683b7a292aa6057fd878fcfe785c6a4c) |
| Recover: 5 accruedTest that nobody claimed | [`61262ba6968a1504f30aa293c1ebaf1079cd6ed4aa832508c7a4d5809e6656be`](https://preprod.cardanoscan.io/transaction/61262ba6968a1504f30aa293c1ebaf1079cd6ed4aa832508c7a4d5809e6656be) |
| Pause: propose | [`7827505a1be0d0d2a4a7d7949d1736d50c8ed895e16dbc4b95df6cfc1f376a94`](https://preprod.cardanoscan.io/transaction/7827505a1be0d0d2a4a7d7949d1736d50c8ed895e16dbc4b95df6cfc1f376a94) |
| Pause: apply | [`9a3e7241c5ed43e44b0e11a0fcd0f0d41ff7e84154fbaae650ad04e7d98489e8`](https://preprod.cardanoscan.io/transaction/9a3e7241c5ed43e44b0e11a0fcd0f0d41ff7e84154fbaae650ad04e7d98489e8) |
| Claim: the investor, 50 accruedTest | [`048c0882d7076fc5f4bf30b7a453679036494066d23b75d44aa93a4e2dccc7fc`](https://preprod.cardanoscan.io/transaction/048c0882d7076fc5f4bf30b7a453679036494066d23b75d44aa93a4e2dccc7fc) |
| Claim: Bruno, the rest | [`cdb3a480869896a8f967627500243ff64954fb47393f3c08c98162c77e829a60`](https://preprod.cardanoscan.io/transaction/cdb3a480869896a8f967627500243ff64954fb47393f3c08c98162c77e829a60) |

## Salaries in ADA

| Step | Transaction |
|---|---|
| Launch: 7-day window | [`61e9a174443b0462c565f715bef4d79fdfec8533066d7d65d32ceaf754b79545`](https://preprod.cardanoscan.io/transaction/61e9a174443b0462c565f715bef4d79fdfec8533066d7d65d32ceaf754b79545) |
| Launch: 2-minute window | [`b4e06390216a44945a7097830bd5db38f4b4bb65a067c6a4d6feee238a929574`](https://preprod.cardanoscan.io/transaction/b4e06390216a44945a7097830bd5db38f4b4bb65a067c6a4d6feee238a929574) |
| Send 40 ADA to the investor | [`87dc1532a5ba65d1a9e29702ab62252857ab0c5fad01b14bad66bb1875680360`](https://preprod.cardanoscan.io/transaction/87dc1532a5ba65d1a9e29702ab62252857ab0c5fad01b14bad66bb1875680360) |
| Pay: Ana 50 and Bruno 20 ADA | [`9c9b00dbde9638213afbd33a3dc8bf9d6b782cdd3cbde82405010df6feddce25`](https://preprod.cardanoscan.io/transaction/9c9b00dbde9638213afbd33a3dc8bf9d6b782cdd3cbde82405010df6feddce25) |
| Pay: 5 ADA with a 2-minute window | [`05144697aeb2cbb08c780a233ffce22472cdcc1757ff55cfc566a20e5e12c9f7`](https://preprod.cardanoscan.io/transaction/05144697aeb2cbb08c780a233ffce22472cdcc1757ff55cfc566a20e5e12c9f7) |
| Claim: Bruno, part of 20 ADA | [`ffb8adaa35b8216c71ff35080d30828c5ff063adc53cff747fc414ff2a2fa406`](https://preprod.cardanoscan.io/transaction/ffb8adaa35b8216c71ff35080d30828c5ff063adc53cff747fc414ff2a2fa406) |
| List: Ana, 50 ADA for 48 | [`4f099a905316dd95303ed29ea77446d5e35d2b0819115202e6540e4fbc230a6a`](https://preprod.cardanoscan.io/transaction/4f099a905316dd95303ed29ea77446d5e35d2b0819115202e6540e4fbc230a6a) |
| Buy: the investor pays 48 ADA | [`9b34a5db757b4dbd1f588a9cdf64929df63f76782840f227781787cc66e59c23`](https://preprod.cardanoscan.io/transaction/9b34a5db757b4dbd1f588a9cdf64929df63f76782840f227781787cc66e59c23) |
| List: Bruno, a payslip with a 2-minute window | [`639a90e57ed2bb4413d637bb1d7b31f9abeb14925f825cb5611c5b38e55a3bb3`](https://preprod.cardanoscan.io/transaction/639a90e57ed2bb4413d637bb1d7b31f9abeb14925f825cb5611c5b38e55a3bb3) |
| Withdraw: Bruno takes the listing back | [`7168a2a2504f413f02f01efe6fb2af3de9933ba1f9e9b0f4cb4307f5c4e684ea`](https://preprod.cardanoscan.io/transaction/7168a2a2504f413f02f01efe6fb2af3de9933ba1f9e9b0f4cb4307f5c4e684ea) |
| Recover: 5 ADA that nobody claimed | [`4d73f0652cfe29c5972538eec75c1e12de399cd4031768f58ad689ff2deff795`](https://preprod.cardanoscan.io/transaction/4d73f0652cfe29c5972538eec75c1e12de399cd4031768f58ad689ff2deff795) |
| Pause: propose | [`8300db0d7198b4efda49bf711eb7453888939550d042f5a7bfe70d5350069fa7`](https://preprod.cardanoscan.io/transaction/8300db0d7198b4efda49bf711eb7453888939550d042f5a7bfe70d5350069fa7) |
| Pause: apply | [`d0ec5e5506ef90391b8dcc234f40b89b08ce7f1351fab6f09585037d754171d2`](https://preprod.cardanoscan.io/transaction/d0ec5e5506ef90391b8dcc234f40b89b08ce7f1351fab6f09585037d754171d2) |
| Claim: the investor, 50 ADA | [`cc4f5d41547e76e9dec5c5cae64e0d3a358000d5bc938d6575d34183f02d5a97`](https://preprod.cardanoscan.io/transaction/cc4f5d41547e76e9dec5c5cae64e0d3a358000d5bc938d6575d34183f02d5a97) |
| Claim: Bruno, the rest | [`72b870cf89b5a91768f357d973e85a6c03d21e360af8202c77ab2c2620a82e02`](https://preprod.cardanoscan.io/transaction/72b870cf89b5a91768f357d973e85a6c03d21e360af8202c77ab2c2620a82e02) |
| Pay: 30 days, Ana 100, Bruno 30 and the employer 5 ADA | [`f25357b235fadac60b2011a5714a43bcb9bed499b920717af89acaa7fa68cf80`](https://preprod.cardanoscan.io/transaction/f25357b235fadac60b2011a5714a43bcb9bed499b920717af89acaa7fa68cf80) |
| List: Bruno, the 30 ADA of 30 days for 27 | [`a5fc4c77a6cfcf9dcdf5aa08046ed6951d275cff3e8a203b61dad04a75cac66f`](https://preprod.cardanoscan.io/transaction/a5fc4c77a6cfcf9dcdf5aa08046ed6951d275cff3e8a203b61dad04a75cac66f) |

## A payroll of a team

Two of three members approve each transaction of this payroll. The first one builds and signs it, and the second one reads it from its CBOR, signs it and sends it.

| Step | Transaction |
|---|---|
| Register the team | [`bee828b703cf2e206e39235172d02f1aca73be1ee55140dbe7c00407a5c0a2f1`](https://preprod.cardanoscan.io/transaction/bee828b703cf2e206e39235172d02f1aca73be1ee55140dbe7c00407a5c0a2f1) |
| Launch: a team, 2 of 3 | [`e875f9c90dce78fe63a907cec54a8510b4de1298a6900902bfa186044dcafdd3`](https://preprod.cardanoscan.io/transaction/e875f9c90dce78fe63a907cec54a8510b4de1298a6900902bfa186044dcafdd3) |
| Pay: 10 ADA, approved by two | [`84ba03a7dce2494b4f6fcbe620006348bc2be0a418887f25e3dd3da19a1d90e6`](https://preprod.cardanoscan.io/transaction/84ba03a7dce2494b4f6fcbe620006348bc2be0a418887f25e3dd3da19a1d90e6) |
| Recover: 10 ADA, approved by two | [`b5f79dd5679f838c60c062c98eb6351b4544f6b8a00e40a21807b30bb3545e33`](https://preprod.cardanoscan.io/transaction/b5f79dd5679f838c60c062c98eb6351b4544f6b8a00e40a21807b30bb3545e33) |
| Pause: propose, approved by two | [`237b1000d46091bb194e825a9adb11b4351b0f8c30d70b9673e232c1aed3ddd5`](https://preprod.cardanoscan.io/transaction/237b1000d46091bb194e825a9adb11b4351b0f8c30d70b9673e232c1aed3ddd5) |
| Pause: apply, approved by two | [`be4fe3d25d8cd9cb22baa0a018e7fb3a2d275c27858afad6c1f71cf84cf0b044`](https://preprod.cardanoscan.io/transaction/be4fe3d25d8cd9cb22baa0a018e7fb3a2d275c27858afad6c1f71cf84cf0b044) |

## Transactions the node rejected

Each one copies an honest transaction of the runs, changes one thing and was signed and sent to a preprod node. The node rejected it for a failed script and took no collateral, so none is on the chain.

| Transaction | Rejected by | Tried in |
|---|---|---|
| Pay a period that is already recoverable | P6 | ADA and accruedTest |
| Pay without a limit on when | P6 | ADA and accruedTest |
| Claim without the payslip | W2 | ADA and accruedTest |
| Buy and keep one lovelace of the listing | M1 | ADA and accruedTest |
| Buy and pay the seller one unit less | M1 | ADA and accruedTest |
| Buy without the market fee | M5 | ADA and accruedTest |
| Buy a payslip that is about to be recoverable | M4 | ADA and accruedTest |
| Take back a listing of someone else | L1 | ADA and accruedTest |
| Recover before the claim window closes | the vesting contract | ADA and accruedTest |
| Pay from a paused payroll | P2 | ADA and accruedTest |
| Deregister the payslip credential | R2 | ADA and accruedTest |
| Pay in ADA from a payroll in accruedTest | P7 | accruedTest |
| Approve for a team with the signature of one member | the script of the team | a team |
| Approve for a team with a member and a stranger | the script of the team | a team |
| Pay with the signatures of a team and without its approval | P3 | a team |
| Recover with the signatures of a team and without its approval | the vesting contract | a team |

## The first version of the contracts

accrued paid only in ADA in the version that entered the hackathon. These transactions ran on it, several of them from the web app and signed with Lace.

### The first demo payroll

The employer launched the payroll, paid one period of 5 tADA to two addresses and claimed part of the first salary. Its Settings policy is `659f6051631d35291c18fbbf72809b2fc0659391277402a96d22eab6`.

| Step | Transaction |
|---|---|
| Launch: Settings and the `payslip` credential registration | [`4762a53532c5d7e35087eec443f6ff6914e4ab83fac386f53f1cce5bd284766a`](https://preprod.cardanoscan.io/transaction/4762a53532c5d7e35087eec443f6ff6914e4ab83fac386f53f1cce5bd284766a) |
| Payment of a period to two employees | [`bc97f38563b7a8a9873cfe4745ba92d96cf3b9bc5cae037b11ecf0288f0ab56f`](https://preprod.cardanoscan.io/transaction/bc97f38563b7a8a9873cfe4745ba92d96cf3b9bc5cae037b11ecf0288f0ab56f) |
| Partial claim with a payslip | [`2c1fd1961389fc7350088b69e742fa6a9e6d2af55841a25074dff3a2ea66ba2d`](https://preprod.cardanoscan.io/transaction/2c1fd1961389fc7350088b69e742fa6a9e6d2af55841a25074dff3a2ea66ba2d) |
| Payment of a 10-minute period to a Lace wallet | [`37ba72a6bc2197b5127450cc021a1f4ba69781251b843805dfc7bf438e95eab6`](https://preprod.cardanoscan.io/transaction/37ba72a6bc2197b5127450cc021a1f4ba69781251b843805dfc7bf438e95eab6) |
| Partial claim from the web app, signed with Lace | [`8530c1c261670acf685ea2cd674b88643bd84546e9a725b7d24f234d8ab42b64`](https://preprod.cardanoscan.io/transaction/8530c1c261670acf685ea2cd674b88643bd84546e9a725b7d24f234d8ab42b64) |
| Payment of a 30-day period of 500 ADA to a Lace wallet | [`978e5ca24ed48d4eca3bd1bc2d430fc0c45255c750a812317de2ef8f2a49745f`](https://preprod.cardanoscan.io/transaction/978e5ca24ed48d4eca3bd1bc2d430fc0c45255c750a812317de2ef8f2a49745f) |

### A payroll created from the web app

A second payroll walked the [*Try it*](../README.md#try-it) path from the web app, with every transaction signed in Lace by a wallet other than the deployer's:

| Step | Transaction |
|---|---|
| Create the payroll: Settings and the `payslip` credential registration | [`58141251914bdb3075a75cdda6927ec70b3bd91b777237faa282e74910390a67`](https://preprod.cardanoscan.io/transaction/58141251914bdb3075a75cdda6927ec70b3bd91b777237faa282e74910390a67) |
| Pay a 2-minute period of 5 and 3 ADA | [`3bcc1c655ffda24ca01ce60034a364a6257429bf25b74dcaee2388f77c3e08cc`](https://preprod.cardanoscan.io/transaction/3bcc1c655ffda24ca01ce60034a364a6257429bf25b74dcaee2388f77c3e08cc) |
| Claim the 5 ADA salary with its payslip | [`41b51f582960956b88e164dec0b5c14ebdc11361525be2acbd13e4cb9ab08c4e`](https://preprod.cardanoscan.io/transaction/41b51f582960956b88e164dec0b5c14ebdc11361525be2acbd13e4cb9ab08c4e) |
| Recover the unclaimed 3 ADA after the claim window | [`c1794561ea5d41ecd07fd58b94a29fd6d96da5556b5b8113811a4b7b3884d3e9`](https://preprod.cardanoscan.io/transaction/c1794561ea5d41ecd07fd58b94a29fd6d96da5556b5b8113811a4b7b3884d3e9) |

### The market

The market ran on preprod from the web app too. An employee listed a payslip and a second Lace account bought it:

| Step | Transaction |
|---|---|
| Pay a 2-hour period of 10 ADA to the employee | [`6aebaf5d0e84a381c87fe13367c05307ac866b8cbf7aaeb62e0d827db60d03fc`](https://preprod.cardanoscan.io/transaction/6aebaf5d0e84a381c87fe13367c05307ac866b8cbf7aaeb62e0d827db60d03fc) |
| List a payslip for 9 ADA, and withdraw that listing | [`e3bb774dcd26db4f4153771f92e97724a25ec32fe0f66ae7910e5361a8a1a211`](https://preprod.cardanoscan.io/transaction/e3bb774dcd26db4f4153771f92e97724a25ec32fe0f66ae7910e5361a8a1a211), [`f18d6bdc8611bbd482b9c4337877bad9e79ab7c17d823f068d971215d90cc868`](https://preprod.cardanoscan.io/transaction/f18d6bdc8611bbd482b9c4337877bad9e79ab7c17d823f068d971215d90cc868) |
| List the 10 ADA payslip for 9 ADA | [`683bafbace5deb71dedb9567cbb5dfa42634e08e51f9276e5775c2f259d41066`](https://preprod.cardanoscan.io/transaction/683bafbace5deb71dedb9567cbb5dfa42634e08e51f9276e5775c2f259d41066) |
| Buy it from another account: the seller gets 8.91 ADA and the treasury 1.5 ADA, the lowest an output holds, for a 0.09 ADA fee | [`2f83d06927922a4fd33c66d4e5961598eb19528de2b4502062ab9ed9290e76f8`](https://preprod.cardanoscan.io/transaction/2f83d06927922a4fd33c66d4e5961598eb19528de2b4502062ab9ed9290e76f8) |
| The buyer claims 4.545833 ADA from the hosted demo, and the rest keeps accruing for the payslip | [`40856a362f10c91d5e8d9091dcd28989d02f5c2a5ed871b8ef0688c97113a9fc`](https://preprod.cardanoscan.io/transaction/40856a362f10c91d5e8d9091dcd28989d02f5c2a5ed871b8ef0688c97113a9fc) |
| Pay a 1-hour period of 5 ADA from the CLI through Demeter instead of Koios | [`8506a978dbbf486b9c7686cc0a543ca16100f44cffe7d3b7228d828eb927ac64`](https://preprod.cardanoscan.io/transaction/8506a978dbbf486b9c7686cc0a543ca16100f44cffe7d3b7228d828eb927ac64) |
