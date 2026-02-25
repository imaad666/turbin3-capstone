import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AnchorProvider,
  BN,
  Idl,
  Program,
} from "@coral-xyz/anchor";
import {
  clusterApiUrl,
  Connection,
  PublicKey,
  SystemProgram,
} from "@solana/web3.js";
import idl from "../../target/idl/ntrs_valut.json";

type PhantomProvider = {
  isPhantom: boolean;
  publicKey: PublicKey | null;
  connect: () => Promise<{ publicKey: PublicKey }>;
  disconnect: () => Promise<void>;
  signTransaction: (...args: any[]) => Promise<any>;
  signAllTransactions: (...args: any[]) => Promise<any>;
};

declare global {
  interface Window {
    solana?: PhantomProvider;
  }
}

const PROGRAM_ID = new PublicKey(
  (idl as any).metadata?.address ?? "6sVWgiCBqCWHZToY5w8Uam5adpM732Ntp1XUARpY61eV"
);

export const App: React.FC = () => {
  const [wallet, setWallet] = useState<PhantomProvider | null>(null);
  const [publicKey, setPublicKey] = useState<PublicKey | null>(null);
  const [vaultPda, setVaultPda] = useState<PublicKey | null>(null);
  const [vaultBalance, setVaultBalance] = useState<number | null>(null);
  const [status, setStatus] = useState<string>("");

  const [depositAmount, setDepositAmount] = useState<string>("0.1");
  const [spenderAddress, setSpenderAddress] = useState<string>("");
  const [allowanceAmount, setAllowanceAmount] = useState<string>("0.2");
  const [withdrawAmount, setWithdrawAmount] = useState<string>("0.1");

  const connection = useMemo(
    () => new Connection(clusterApiUrl("devnet"), "confirmed"),
    []
  );

  useEffect(() => {
    if ("solana" in window && window.solana?.isPhantom) {
      setWallet(window.solana);
    }
  }, []);

  const getProviderAndProgram = useCallback(() => {
    if (!wallet || !wallet.publicKey) {
      throw new Error("Wallet not connected");
    }

    const anchorWallet = {
      publicKey: wallet.publicKey,
      signTransaction: wallet.signTransaction.bind(wallet),
      signAllTransactions: wallet.signAllTransactions.bind(wallet),
    } as any;

    const provider = new AnchorProvider(connection, anchorWallet, {
      preflightCommitment: "confirmed",
    });
    const program = new Program(idl as Idl, PROGRAM_ID, provider);
    return { provider, program };
  }, [wallet, connection]);

  const refreshVaultBalance = useCallback(async () => {
    if (!vaultPda) return;
    const bal = await connection.getBalance(vaultPda);
    setVaultBalance(bal);
  }, [connection, vaultPda]);

  const handleConnect = useCallback(async () => {
    if (!wallet) {
      setStatus("Phantom wallet not found");
      return;
    }
    try {
      const res = await wallet.connect();
      setPublicKey(res.publicKey);

      const [vault] = PublicKey.findProgramAddressSync(
        [Buffer.from("vault"), res.publicKey.toBuffer()],
        PROGRAM_ID
      );
      setVaultPda(vault);
      setStatus("Wallet connected");
    } catch (e) {
      console.error(e);
      setStatus("Failed to connect wallet");
    }
  }, [wallet]);

  const handleInitializeVault = useCallback(async () => {
    try {
      const { program } = getProviderAndProgram();
      if (!publicKey || !vaultPda) throw new Error("No wallet or vault PDA");

      setStatus("Initializing vault...");
      await program.methods
        .initializeVault()
        .accounts({
          owner: publicKey,
          vault: vaultPda,
          systemProgram: SystemProgram.programId,
        })
        .rpc();

      setStatus("Vault initialized");
      await refreshVaultBalance();
    } catch (e: any) {
      console.error(e);
      setStatus(`Initialize failed: ${e.message ?? e.toString()}`);
    }
  }, [getProviderAndProgram, publicKey, vaultPda, refreshVaultBalance]);

  const handleDeposit = useCallback(async () => {
    try {
      const { program } = getProviderAndProgram();
      if (!publicKey || !vaultPda) throw new Error("No wallet or vault PDA");

      const lamports = new BN(
        Math.floor(parseFloat(depositAmount || "0") * 1_000_000_000)
      );

      setStatus("Depositing...");
      await program.methods
        .deposit(lamports)
        .accounts({
          owner: publicKey,
          vault: vaultPda,
        })
        .rpc();

      setStatus("Deposit successful");
      await refreshVaultBalance();
    } catch (e: any) {
      console.error(e);
      setStatus(`Deposit failed: ${e.message ?? e.toString()}`);
    }
  }, [getProviderAndProgram, publicKey, vaultPda, depositAmount, refreshVaultBalance]);

  const handleSetAllowance = useCallback(async () => {
    try {
      const { program } = getProviderAndProgram();
      if (!publicKey || !vaultPda) throw new Error("No wallet or vault PDA");
      if (!spenderAddress) throw new Error("Spender address required");

      const spender = new PublicKey(spenderAddress);
      const totalAllowed = new BN(
        Math.floor(parseFloat(allowanceAmount || "0") * 1_000_000_000)
      );

      const [allowancePda] = PublicKey.findProgramAddressSync(
        [Buffer.from("allowance"), vaultPda.toBuffer(), spender.toBuffer()],
        PROGRAM_ID
      );

      setStatus("Setting allowance...");
      await program.methods
        .setAllowance(totalAllowed, true)
        .accounts({
          owner: publicKey,
          vault: vaultPda,
          spender,
          allowance: allowancePda,
          systemProgram: SystemProgram.programId,
        })
        .rpc();

      setStatus("Allowance set");
    } catch (e: any) {
      console.error(e);
      setStatus(`Set allowance failed: ${e.message ?? e.toString()}`);
    }
  }, [getProviderAndProgram, publicKey, vaultPda, spenderAddress, allowanceAmount]);

  const handleWithdraw = useCallback(async () => {
    try {
      const { program } = getProviderAndProgram();
      if (!publicKey) throw new Error("No wallet");

      if (!vaultPda) {
        const [vault] = PublicKey.findProgramAddressSync(
          [Buffer.from("vault"), publicKey.toBuffer()],
          PROGRAM_ID
        );
        setVaultPda(vault);
      }

      const lamports = new BN(
        Math.floor(parseFloat(withdrawAmount || "0") * 1_000_000_000)
      );

      const [ownerVaultPda] = PublicKey.findProgramAddressSync(
        [Buffer.from("vault"), publicKey.toBuffer()],
        PROGRAM_ID
      );

      const [allowancePda] = PublicKey.findProgramAddressSync(
        [Buffer.from("allowance"), ownerVaultPda.toBuffer(), publicKey.toBuffer()],
        PROGRAM_ID
      );

      setStatus("Withdrawing...");
      await program.methods
        .withdraw(lamports)
        .accounts({
          spender: publicKey,
          vault: ownerVaultPda,
          allowance: allowancePda,
        })
        .rpc();

      setStatus("Withdraw successful");
      await refreshVaultBalance();
    } catch (e: any) {
      console.error(e);
      setStatus(`Withdraw failed: ${e.message ?? e.toString()}`);
    }
  }, [getProviderAndProgram, publicKey, vaultPda, withdrawAmount, refreshVaultBalance]);

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#020617",
        color: "#e5e7eb",
        fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, sans-serif",
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: 720,
          padding: 24,
          borderRadius: 16,
          background:
            "radial-gradient(circle at top, rgba(56,189,248,0.18), transparent 60%), #020617",
          boxShadow: "0 25px 60px rgba(15,23,42,0.9)",
          border: "1px solid rgba(148,163,184,0.2)",
        }}
      >
        <header
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: 24,
          }}
        >
          <div>
            <h1 style={{ fontSize: 24, fontWeight: 600 }}>Allowance Vault</h1>
            <p style={{ fontSize: 13, color: "#9ca3af" }}>
              Time-independent vault with per-spender spend limits.
            </p>
          </div>
          <button
            onClick={handleConnect}
            style={{
              padding: "8px 16px",
              borderRadius: 999,
              border: "none",
              cursor: "pointer",
              background:
                "linear-gradient(135deg, #22c55e, #16a34a, #22c55e)",
              color: "#0f172a",
              fontWeight: 600,
              fontSize: 13,
            }}
          >
            {publicKey ? "Connected" : "Connect Phantom"}
          </button>
        </header>

        <section
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
            gap: 16,
          }}
        >
          <div
            style={{
              padding: 16,
              borderRadius: 12,
              backgroundColor: "rgba(15,23,42,0.9)",
              border: "1px solid rgba(148,163,184,0.3)",
            }}
          >
            <h2 style={{ fontSize: 16, fontWeight: 600, marginBottom: 8 }}>
              Vault (Owner)
            </h2>
            <p style={{ fontSize: 13, color: "#9ca3af", marginBottom: 8 }}>
              Connected as:{" "}
              <span style={{ fontFamily: "monospace" }}>
                {publicKey?.toBase58().slice(0, 4)}...
                {publicKey?.toBase58().slice(-4)}
              </span>
            </p>
            <p style={{ fontSize: 13, color: "#9ca3af", marginBottom: 8 }}>
              Vault PDA:{" "}
              <span style={{ fontFamily: "monospace" }}>
                {vaultPda
                  ? vaultPda.toBase58().slice(0, 4) +
                    "..." +
                    vaultPda.toBase58().slice(-4)
                  : "–"}
              </span>
            </p>
            <p style={{ fontSize: 13, color: "#9ca3af", marginBottom: 12 }}>
              Vault balance:{" "}
              {vaultBalance !== null
                ? `${(vaultBalance / 1_000_000_000).toFixed(4)} SOL`
                : "–"}
            </p>

            <button
              onClick={handleInitializeVault}
              style={{
                width: "100%",
                padding: "8px 12px",
                borderRadius: 8,
                border: "none",
                backgroundColor: "#38bdf8",
                color: "#0f172a",
                fontWeight: 600,
                cursor: "pointer",
                fontSize: 13,
                marginBottom: 10,
              }}
            >
              Initialize Vault
            </button>

            <div style={{ marginTop: 8 }}>
              <label
                style={{
                  display: "block",
                  fontSize: 12,
                  marginBottom: 4,
                }}
              >
                Deposit amount (SOL)
              </label>
              <input
                value={depositAmount}
                onChange={(e) => setDepositAmount(e.target.value)}
                style={{
                  width: "100%",
                  padding: "8px 10px",
                  borderRadius: 8,
                  border: "1px solid rgba(148,163,184,0.6)",
                  backgroundColor: "#020617",
                  color: "#e5e7eb",
                  fontSize: 13,
                  marginBottom: 8,
                }}
              />
              <button
                onClick={handleDeposit}
                style={{
                  width: "100%",
                  padding: "8px 12px",
                  borderRadius: 8,
                  border: "none",
                  backgroundColor: "#22c55e",
                  color: "#022c22",
                  fontWeight: 600,
                  cursor: "pointer",
                  fontSize: 13,
                }}
              >
                Deposit
              </button>
            </div>
          </div>

          <div
            style={{
              padding: 16,
              borderRadius: 12,
              backgroundColor: "rgba(15,23,42,0.9)",
              border: "1px solid rgba(148,163,184,0.3)",
            }}
          >
            <h2 style={{ fontSize: 16, fontWeight: 600, marginBottom: 8 }}>
              Allowance (Owner)
            </h2>
            <p style={{ fontSize: 13, color: "#9ca3af", marginBottom: 12 }}>
              Grant a spender a maximum amount they can withdraw from your vault.
            </p>

            <label
              style={{
                display: "block",
                fontSize: 12,
                marginBottom: 4,
              }}
            >
              Spender address
            </label>
            <input
              value={spenderAddress}
              onChange={(e) => setSpenderAddress(e.target.value.trim())}
              placeholder="Spender public key"
              style={{
                width: "100%",
                padding: "8px 10px",
                borderRadius: 8,
                border: "1px solid rgba(148,163,184,0.6)",
                backgroundColor: "#020617",
                color: "#e5e7eb",
                fontSize: 13,
                marginBottom: 8,
              }}
            />

            <label
              style={{
                display: "block",
                fontSize: 12,
                marginBottom: 4,
              }}
            >
              Allowance amount (SOL)
            </label>
            <input
              value={allowanceAmount}
              onChange={(e) => setAllowanceAmount(e.target.value)}
              style={{
                width: "100%",
                padding: "8px 10px",
                borderRadius: 8,
                border: "1px solid rgba(148,163,184,0.6)",
                backgroundColor: "#020617",
                color: "#e5e7eb",
                fontSize: 13,
                marginBottom: 8,
              }}
            />

            <button
              onClick={handleSetAllowance}
              style={{
                width: "100%",
                padding: "8px 12px",
                borderRadius: 8,
                border: "none",
                backgroundColor: "#a855f7",
                color: "#020617",
                fontWeight: 600,
                cursor: "pointer",
                fontSize: 13,
              }}
            >
              Set / Reset Allowance
            </button>
          </div>

          <div
            style={{
              padding: 16,
              borderRadius: 12,
              backgroundColor: "rgba(15,23,42,0.9)",
              border: "1px solid rgba(148,163,184,0.3)",
            }}
          >
            <h2 style={{ fontSize: 16, fontWeight: 600, marginBottom: 8 }}>
              Withdraw (Spender)
            </h2>
            <p style={{ fontSize: 13, color: "#9ca3af", marginBottom: 12 }}>
              Connect as a spender whose address has been granted an allowance.
            </p>

            <label
              style={{
                display: "block",
                fontSize: 12,
                marginBottom: 4,
              }}
            >
              Withdraw amount (SOL)
            </label>
            <input
              value={withdrawAmount}
              onChange={(e) => setWithdrawAmount(e.target.value)}
              style={{
                width: "100%",
                padding: "8px 10px",
                borderRadius: 8,
                border: "1px solid rgba(148,163,184,0.6)",
                backgroundColor: "#020617",
                color: "#e5e7eb",
                fontSize: 13,
                marginBottom: 8,
              }}
            />

            <button
              onClick={handleWithdraw}
              style={{
                width: "100%",
                padding: "8px 12px",
                borderRadius: 8,
                border: "none",
                backgroundColor: "#f97316",
                color: "#0f172a",
                fontWeight: 600,
                cursor: "pointer",
                fontSize: 13,
              }}
            >
              Withdraw
            </button>
          </div>
        </section>

        {status && (
          <div
            style={{
              marginTop: 20,
              padding: 10,
              borderRadius: 8,
              backgroundColor: "rgba(15,23,42,0.9)",
              border: "1px solid rgba(148,163,184,0.4)",
              fontSize: 13,
            }}
          >
            {status}
          </div>
        )}
      </div>
    </div>
  );
};

