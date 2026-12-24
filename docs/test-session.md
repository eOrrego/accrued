# Get ready for a test session

Four steps to do before the call, in about 15 minutes. You need a computer with Chrome, Brave or Edge.

Everything runs on preprod, a Cardano test network. Test ADA has no value, the contracts are not audited, and no step asks for real money.

## Before the call

1. **Install Lace and create a wallet.** Get the browser extension from [lace.io](https://www.lace.io). Create a new wallet for this test, without real funds, and keep its password at hand, because Lace asks for it on every signature. Nobody from accrued will ask for your recovery phrase.

2. **Switch Lace to preprod.** In the **Network** setting of Lace, choose **Testnet**, then **Preprod** for Cardano, and confirm. Lace also offers **Preview**, another test network where accrued does not run.

3. **Get test ADA.** Copy your address from Lace, which starts with `addr_test1`, and open the [Cardano faucet](https://docs.cardano.org/cardano-testnets/tools/faucet).
   - Change **Environment** to **Preprod Testnet**. The form starts on Preview Testnet, and funds sent there do not work here.
   - Paste your address, leave **API Key** empty and click **Request funds**.
   - The funds arrive within a few minutes. The session uses about 110 test ADA.

4. **Connect.** Open [accrued.plslab.dev](https://accrued.plslab.dev) in the same browser, click **Connect Lace** and authorize the site. You are ready when you see **Your payslips**, **Your payrolls** and **Market**.

## If it does not connect

| What you see | What to do |
|---|---|
| **Get the Lace wallet**, and no **Connect Lace** | Reload the page. Lace has to be installed in this browser and profile. |
| "Lace has no funds on preprod" | Wait a few minutes and connect again. If it stays, the faucet sent the funds to Preview: request them again with **Preprod Testnet**. |
| "Lace is on a network other than preprod" | Choose **Preprod** in the **Network** setting of Lace and connect again. |

If something else stops you, leave it as it is and bring it to the call. Where you get stuck is what the session is for.

## In the call

It takes 20 minutes, and you share your screen. You create a payroll, pay two people for a short period, and collect part of a salary while it accrues. One of the two addresses is yours, and the other one comes from us.

Each step is one signature in Lace. Lace labels it a partial signature request, which is expected here. A transaction usually confirms in under a minute, and Lace can take two more to show it.

Your test address and the payments stay public on preprod, as on any Cardano network.

## After the call

You can remove the wallet. The test ADA left in it has no value.
