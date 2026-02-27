## TURBIN3 Capstone Project – Allowance Vault

This project implements an **Allowance Vault** on Solana using **Anchor** plus a minimal **React frontend**.

### Tests

![tests](tests.png)

### High-level design

- **Vault PDA**: one per owner, holds SOL.
- **Allowance PDA**: one per `(vault, spender)`, tracks:
  - `amount`: total allowance limit.
  - `spent`: how much the spender has already withdrawn.
- **Unique constraint**: on each `withdraw` the program enforces  
  `spent + requested_withdraw <= amount`.  
  If this fails, the transaction errors with `AllowanceExceeded`.

### On-chain instructions

- `initialize_vault(owner)`  
  - Creates a vault PDA derived with seeds `[b"vault", owner]`.  
  - Stores `owner` and a `bump`.

- `deposit(owner, amount)`  
  - Owner moves lamports from their wallet into the vault PDA.

- `set_allowance(owner, spender, total_allowed, reset_spent)`  
  - Creates or updates the allowance PDA derived with  
    `[b"allowance", vault, spender]`.  
  - If `reset_spent == true`, `spent` is set to `0`.  
  - If `reset_spent == false`, the program rejects lowering `amount`
    below the already `spent` total (`AllowanceLessThanAlreadySpent`).

- `withdraw(spender, amount)`  
  - Checks `spent + amount <= allowance.amount` (`AllowanceExceeded` if not).  
  - Checks vault has enough lamports.  
  - Transfers from vault PDA to `spender` and updates `spent`.

### Folder structure

- `ntrs-valut/programs/ntrs-valut/src/lib.rs` – Anchor program (Allowance Vault).
- `ntrs-valut/tests/ntrs-valut.ts` – Anchor tests covering:
  - Vault initialization & funding.
  - Creating allowance.
  - Valid withdrawals within allowance.
  - Rejection when exceeding remaining allowance.
  - Increasing allowance after some spending.
- `ntrs-valut/app` – React + Vite frontend (connect wallet, initialize vault, set allowance, deposit, withdraw).

### Running tests

From `ntrs-valut/`:

```bash
anchor test
```

All tests should pass; capture a screenshot of the passing test run and add it to this README or keep `test.png` updated.

### Devnet deployment

1. Build and test locally:

```bash
anchor build
anchor test
```

2. Configure devnet:

```bash
solana config set --url https://api.devnet.solana.com
solana airdrop 2
```

3. Deploy:

```bash
anchor deploy --provider.cluster devnet
```

4. Update `Anchor.toml` and, if needed, the frontend config with the final **Program ID** printed by `anchor deploy`.

### Frontend usage (devnet)

From `ntrs-valut/app`:

```bash
yarn install
yarn dev
```

Then:

1. Open the app in your browser.
2. Connect a devnet wallet (e.g. Phantom).
3. Initialize a vault as the owner, deposit SOL, and set allowances for spenders.
4. Connect as a spender and withdraw up to your allowed limit.

The UI directly calls the Anchor program on devnet using the generated IDL.