import * as anchor from "@coral-xyz/anchor";
import BN from "bn.js";
import { assert } from "chai";
import { SystemProgram, PublicKey, LAMPORTS_PER_SOL } from "@solana/web3.js";

describe("ntrs_valut - allowance vault", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const program = anchor.workspace.NtrsValut as anchor.Program;

  const owner = provider.wallet;
  const spender = anchor.web3.Keypair.generate();

  let vaultPda: PublicKey;
  let allowancePda: PublicKey;

  it("Airdrops SOL to spender for fees", async () => {
    const sig = await provider.connection.requestAirdrop(
      spender.publicKey,
      2 * LAMPORTS_PER_SOL
    );
    await provider.connection.confirmTransaction(sig);
  });

  it("Initializes the vault", async () => {
    [vaultPda] = PublicKey.findProgramAddressSync(
      [Buffer.from("vault"), owner.publicKey.toBuffer()],
      program.programId
    );

    await program.methods
      .initializeVault()
      .accounts({
        owner: owner.publicKey,
        vault: vaultPda,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    const vault = await program.account.vault.fetch(vaultPda);
    assert.ok(vault.owner.equals(owner.publicKey));
  });

  it("Deposits into the vault", async () => {
    const depositAmount = new BN(1 * LAMPORTS_PER_SOL);

    const preVault = await provider.connection.getBalance(vaultPda);

    await program.methods
      .deposit(depositAmount)
      .accounts({
        owner: owner.publicKey,
        vault: vaultPda,
      })
      .rpc();

    const postVault = await provider.connection.getBalance(vaultPda);

    assert.ok(postVault - preVault === depositAmount.toNumber());
  });

  it("Sets allowance for spender", async () => {
    [allowancePda] = PublicKey.findProgramAddressSync(
      [Buffer.from("allowance"), vaultPda.toBuffer(), spender.publicKey.toBuffer()],
      program.programId
    );

    const totalAllowed = new BN(0.5 * LAMPORTS_PER_SOL);

    await program.methods
      .setAllowance(totalAllowed, true)
      .accounts({
        owner: owner.publicKey,
        vault: vaultPda,
        spender: spender.publicKey,
        allowance: allowancePda,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    const allowance = await program.account.allowance.fetch(allowancePda);
    assert.ok(allowance.amount.eq(totalAllowed));
    assert.ok(allowance.spent.eq(new BN(0)));
  });

  it("Allows withdraw within allowance", async () => {
    const withdrawAmount = new BN(0.2 * LAMPORTS_PER_SOL);

    const preSpender = await provider.connection.getBalance(spender.publicKey);
    const preVault = await provider.connection.getBalance(vaultPda);

    await program.methods
      .withdraw(withdrawAmount)
      .accounts({
        spender: spender.publicKey,
        vault: vaultPda,
        allowance: allowancePda,
      })
      .signers([spender])
      .rpc();

    const postSpender = await provider.connection.getBalance(spender.publicKey);
    const postVault = await provider.connection.getBalance(vaultPda);
    const allowance = await program.account.allowance.fetch(allowancePda);

    assert.ok(postSpender > preSpender);
    assert.ok(preVault - postVault === withdrawAmount.toNumber());
    assert.ok(allowance.spent.eq(withdrawAmount));
  });

  it("Blocks withdraw above remaining allowance", async () => {
    const allowance = await program.account.allowance.fetch(allowancePda);
    const remaining = allowance.amount.sub(allowance.spent);
    const tryAmount = remaining.add(new BN(1));

    let failed = false;
    try {
      await program.methods
        .withdraw(tryAmount)
        .accounts({
          spender: spender.publicKey,
          vault: vaultPda,
          allowance: allowancePda,
        })
        .signers([spender])
        .rpc();
    } catch (e) {
      failed = true;
      const msg = (e as Error).toString();
      assert.ok(msg.includes("AllowanceExceeded"));
    }
    assert.ok(failed);
  });

  it("Owner can increase allowance without resetting spent", async () => {
    const newTotal = new BN(1 * LAMPORTS_PER_SOL);

    await program.methods
      .setAllowance(newTotal, false)
      .accounts({
        owner: owner.publicKey,
        vault: vaultPda,
        spender: spender.publicKey,
        allowance: allowancePda,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    const allowance = await program.account.allowance.fetch(allowancePda);
    assert.ok(allowance.amount.eq(newTotal));
  });
});
