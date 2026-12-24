# accrued on preprod

A transaction for each step of the cycle, on Cardano preprod. The scripts, addresses and policies of the deployment are in the [README](../README.md#deployed-on-preprod).

Four accounts of a test wallet ran the whole cycle twice, once in accruedTest and once in ADA: the employer, Ana, Bruno and an investor. Each run uses two payrolls. The one with a claim window of 7 days pays the salaries that are claimed and sold, and the one with a window of 2 minutes shows the recovery and the pause.

## Salaries in accruedTest

accruedTest is a token without value that the employer minted for this run. The payroll treats every token the same way, by its policy and name.

| Step | Transaction |
|---|---|
| Mint 10,000 accruedTest | [`67848085f5178bc28bc6a57f3ec7ed2aba695d7d16561817406401ce8c5aabaa`](https://preprod.cardanoscan.io/transaction/67848085f5178bc28bc6a57f3ec7ed2aba695d7d16561817406401ce8c5aabaa) |
| Launch: 7-day window | [`dc3d302018dad356bbabd643ec2e89c0723c7851cd8fcb380847b356829535c0`](https://preprod.cardanoscan.io/transaction/dc3d302018dad356bbabd643ec2e89c0723c7851cd8fcb380847b356829535c0) |
| Launch: 2-minute window | [`628331fd5c3ed18c3beeb9f992a63f5512c1e2ee98005d622fbaa5097ff7350a`](https://preprod.cardanoscan.io/transaction/628331fd5c3ed18c3beeb9f992a63f5512c1e2ee98005d622fbaa5097ff7350a) |
| Send 100 accruedTest to the investor | [`8f2d5bcf0dac360885e1d9f4a2f204b8b9dae3e9494f62d063d3ac755f245124`](https://preprod.cardanoscan.io/transaction/8f2d5bcf0dac360885e1d9f4a2f204b8b9dae3e9494f62d063d3ac755f245124) |
| Pay: Ana 50 and Bruno 20 accruedTest | [`9a494cb58fc61a78929fa96cb3203cd2220293c3c3ddb1ce564bdf2ec93df60c`](https://preprod.cardanoscan.io/transaction/9a494cb58fc61a78929fa96cb3203cd2220293c3c3ddb1ce564bdf2ec93df60c) |
| Pay: 5 accruedTest with a 2-minute window | [`27f5ac5d484d4b18656d8a8dcd355848ca951f5c787c295430401099311d6eea`](https://preprod.cardanoscan.io/transaction/27f5ac5d484d4b18656d8a8dcd355848ca951f5c787c295430401099311d6eea) |
| Claim: Bruno, part of 20 accruedTest | [`3e102b437b2701977bad03d42e82f42c3142fe81440fdf62ce5d8e22b0e4d1c3`](https://preprod.cardanoscan.io/transaction/3e102b437b2701977bad03d42e82f42c3142fe81440fdf62ce5d8e22b0e4d1c3) |
| List: Ana, 50 accruedTest for 48 | [`c6074ae995b67445670d2bb78ccd57fef2f892ef8d8b3457d52707412dcc0982`](https://preprod.cardanoscan.io/transaction/c6074ae995b67445670d2bb78ccd57fef2f892ef8d8b3457d52707412dcc0982) |
| Buy: the investor pays 48 accruedTest | [`ee576e1a1a6a5e86267867365479947a1616dc6575132848840d8868fdbfe274`](https://preprod.cardanoscan.io/transaction/ee576e1a1a6a5e86267867365479947a1616dc6575132848840d8868fdbfe274) |
| List: Bruno, a payslip with a 2-minute window | [`9708a9b0ad571558c8e0e4c775221b74cbbdf43080c64b17f671cb987822697f`](https://preprod.cardanoscan.io/transaction/9708a9b0ad571558c8e0e4c775221b74cbbdf43080c64b17f671cb987822697f) |
| Withdraw: Bruno takes the listing back | [`416eccc48c893ca790c687bba159aecb6a68a7b09f9d1291a9d8d8588b6aff12`](https://preprod.cardanoscan.io/transaction/416eccc48c893ca790c687bba159aecb6a68a7b09f9d1291a9d8d8588b6aff12) |
| Recover: 5 accruedTest that nobody claimed | [`0274294c29e32342548689efdb6c1ce2be3209dd992cd8e4bb6f82f1c9a21127`](https://preprod.cardanoscan.io/transaction/0274294c29e32342548689efdb6c1ce2be3209dd992cd8e4bb6f82f1c9a21127) |
| Pause: propose | [`bbd74f6293b8482959c6424d9db1fa3383a74ff3c3aabaf1d0b26ddee72a78d3`](https://preprod.cardanoscan.io/transaction/bbd74f6293b8482959c6424d9db1fa3383a74ff3c3aabaf1d0b26ddee72a78d3) |
| Pause: apply | [`a00d1ef0a2e1b3499027103e0327abf35e85fcdddc338919637224b5acf2ec35`](https://preprod.cardanoscan.io/transaction/a00d1ef0a2e1b3499027103e0327abf35e85fcdddc338919637224b5acf2ec35) |
| Claim: the investor, 50 accruedTest | [`859d3d42129e4b5b0866e025297015c9188adb339981513f8d76e594a5c76d29`](https://preprod.cardanoscan.io/transaction/859d3d42129e4b5b0866e025297015c9188adb339981513f8d76e594a5c76d29) |
| Claim: Bruno, the rest | [`42e27feef7b84708e86b37b573bead455e3ffa8a9284078bd01f21cce92de498`](https://preprod.cardanoscan.io/transaction/42e27feef7b84708e86b37b573bead455e3ffa8a9284078bd01f21cce92de498) |

## Salaries in ADA

| Step | Transaction |
|---|---|
| Launch: 7-day window | [`d008015e1661f24e1c7950e6e25bf5bf4940c9d7b20e78e5bcf278b3b93d7e36`](https://preprod.cardanoscan.io/transaction/d008015e1661f24e1c7950e6e25bf5bf4940c9d7b20e78e5bcf278b3b93d7e36) |
| Launch: 2-minute window | [`9f967cd2de77ea800d13522d9a5f122885b55c0d9f2d9f231ca8a145ca33c0d0`](https://preprod.cardanoscan.io/transaction/9f967cd2de77ea800d13522d9a5f122885b55c0d9f2d9f231ca8a145ca33c0d0) |
| Send 100 ADA to the investor | [`d175298f8c36ed890d4c566f6e10207dfe7894592b947168d8a6046a1e787356`](https://preprod.cardanoscan.io/transaction/d175298f8c36ed890d4c566f6e10207dfe7894592b947168d8a6046a1e787356) |
| Pay: Ana 50 and Bruno 20 ADA | [`2902f6041891c8a4c160516b18097ae1314fbdaee328a9bd4658aecfc0febf47`](https://preprod.cardanoscan.io/transaction/2902f6041891c8a4c160516b18097ae1314fbdaee328a9bd4658aecfc0febf47) |
| Pay: 5 ADA with a 2-minute window | [`fa51ff15445d2622363ae7d361b8b365a88c08e1fbcf54564ae6e71c221b7128`](https://preprod.cardanoscan.io/transaction/fa51ff15445d2622363ae7d361b8b365a88c08e1fbcf54564ae6e71c221b7128) |
| Claim: Bruno, part of 20 ADA | [`8afcda458f5762c223a4faea4c6dd5779edf4281b812e950599d30079cd63566`](https://preprod.cardanoscan.io/transaction/8afcda458f5762c223a4faea4c6dd5779edf4281b812e950599d30079cd63566) |
| List: Ana, 50 ADA for 48 | [`8f42682c68779ff358e547546def94a6dc244336bbd7e621da7665e715ac4a10`](https://preprod.cardanoscan.io/transaction/8f42682c68779ff358e547546def94a6dc244336bbd7e621da7665e715ac4a10) |
| Buy: the investor pays 48 ADA | [`368d13cd82476f8f03cb460fbea58dc844385c6da6894986a8f7fee1b5197e45`](https://preprod.cardanoscan.io/transaction/368d13cd82476f8f03cb460fbea58dc844385c6da6894986a8f7fee1b5197e45) |
| List: Bruno, a payslip with a 2-minute window | [`31de1fb401cc3e5e23e93858f9914167e7b6b199ba397fe76d89fdfcd1770457`](https://preprod.cardanoscan.io/transaction/31de1fb401cc3e5e23e93858f9914167e7b6b199ba397fe76d89fdfcd1770457) |
| Withdraw: Bruno takes the listing back | [`1a25d2dacf62ce2456393f5b936a69eaa8534bce4c752b39aaf4b28f883f5408`](https://preprod.cardanoscan.io/transaction/1a25d2dacf62ce2456393f5b936a69eaa8534bce4c752b39aaf4b28f883f5408) |
| Recover: 5 ADA that nobody claimed | [`7a1d32e2b8837067ab1d41b5dfa0b85abe3d4e11091ee76031a6928f8bbacd7a`](https://preprod.cardanoscan.io/transaction/7a1d32e2b8837067ab1d41b5dfa0b85abe3d4e11091ee76031a6928f8bbacd7a) |
| Pause: propose | [`0050a5fa0bb34cffae69918ac015e17b32791c88ad96358b3da9afc27a8fcb7b`](https://preprod.cardanoscan.io/transaction/0050a5fa0bb34cffae69918ac015e17b32791c88ad96358b3da9afc27a8fcb7b) |
| Pause: apply | [`978965fdc919aa195f445138dee1287c873407280a9030e623050d61cd431e11`](https://preprod.cardanoscan.io/transaction/978965fdc919aa195f445138dee1287c873407280a9030e623050d61cd431e11) |
| Claim: the investor, 50 ADA | [`32f1590a9e8d2391d613f0f26f658b10382a69fe1f084f081e04325745594cae`](https://preprod.cardanoscan.io/transaction/32f1590a9e8d2391d613f0f26f658b10382a69fe1f084f081e04325745594cae) |
| Claim: Bruno, the rest | [`891c854488ebc0256afe0cff79b2e922013578d1342882016fdb9591d46aecc8`](https://preprod.cardanoscan.io/transaction/891c854488ebc0256afe0cff79b2e922013578d1342882016fdb9591d46aecc8) |
| Offer: pay Bruno 30 ADA over an hour | [`644e34680301be3931b19e55fbfbbdeba880778c5432b0797e24546e3381fb14`](https://preprod.cardanoscan.io/transaction/644e34680301be3931b19e55fbfbbdeba880778c5432b0797e24546e3381fb14) |
| Offer: list for 27 | [`2c175019e077056e102eb2f36e2910b5cd97970a8d62158cf6c6dc4187acd51b`](https://preprod.cardanoscan.io/transaction/2c175019e077056e102eb2f36e2910b5cd97970a8d62158cf6c6dc4187acd51b) |
| Offer: withdraw | [`e66402c843e0d385f740e75359c2a0d3c8c444571c5be8ea3d6035e2419a0a45`](https://preprod.cardanoscan.io/transaction/e66402c843e0d385f740e75359c2a0d3c8c444571c5be8ea3d6035e2419a0a45) |
| Showcase: the investor returns 100 ADA | [`0c62742e46d17208b6d9b12bb1d31648720e67d584b8ca80e6eb2b0d48872e8b`](https://preprod.cardanoscan.io/transaction/0c62742e46d17208b6d9b12bb1d31648720e67d584b8ca80e6eb2b0d48872e8b) |
| Pay: 30 days, Ana 100 and the employer 5 ADA | [`a2c8b7ca2e2e224cd03caf913cebef96599378ad73db38da465041201f62bb72`](https://preprod.cardanoscan.io/transaction/a2c8b7ca2e2e224cd03caf913cebef96599378ad73db38da465041201f62bb72) |

## Transactions the node rejected

Each one copies an honest transaction of the runs, changes one thing and was signed and sent to a preprod node. The node ran the scripts, rejected it for a failed script and took no collateral, so none is on the chain.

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
