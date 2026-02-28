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

