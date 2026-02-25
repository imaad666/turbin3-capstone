use anchor_lang::{
    prelude::*,
    system_program::{transfer, Transfer},
};

declare_id!("6sVWgiCBqCWHZToY5w8Uam5adpM732Ntp1XUARpY61eV");

#[program]
pub mod ntrs_valut {
    use super::*;

    /// Initialize a vault PDA for the owner.
    pub fn initialize_vault(ctx: Context<InitializeVault>) -> Result<()> {
        let vault = &mut ctx.accounts.vault;
        vault.owner = ctx.accounts.owner.key();
        vault.bump = ctx.bumps.vault;
        Ok(())
    }

    /// Owner deposits lamports into the vault PDA.
    pub fn deposit(ctx: Context<Deposit>, amount: u64) -> Result<()> {
        require!(amount > 0, VaultError::InvalidAmount);

        let cpi_program = ctx.accounts.system_program.to_account_info();
        let cpi_accounts = Transfer {
            from: ctx.accounts.owner.to_account_info(),
            to: ctx.accounts.vault.to_account_info(),
        };
        let cpi_ctx = CpiContext::new(cpi_program, cpi_accounts);
        transfer(cpi_ctx, amount)?;

        Ok(())
    }

    /// Owner creates or updates an allowance for a spender.
    pub fn set_allowance(
        ctx: Context<SetAllowance>,
        total_allowed: u64,
        reset_spent: bool,
    ) -> Result<()> {
        let allowance = &mut ctx.accounts.allowance;

        allowance.vault = ctx.accounts.vault.key();
        allowance.owner = ctx.accounts.owner.key();
        allowance.spender = ctx.accounts.spender.key();
        allowance.bump = ctx.bumps.allowance;

        if reset_spent {
            allowance.spent = 0;
        }

        if !reset_spent {
            require!(
                total_allowed >= allowance.spent,
                VaultError::AllowanceLessThanAlreadySpent
            );
        }

        allowance.amount = total_allowed;

        Ok(())
    }

    /// Spender withdraws from vault, limited by their allowance.
    pub fn withdraw(ctx: Context<Withdraw>, amount: u64) -> Result<()> {
        require!(amount > 0, VaultError::InvalidAmount);

        let vault = &mut ctx.accounts.vault;
        let allowance = &mut ctx.accounts.allowance;
        let spender_info = ctx.accounts.spender.to_account_info();
        let vault_info = vault.to_account_info();

        let new_spent = allowance
            .spent
            .checked_add(amount)
            .ok_or(VaultError::Overflow)?;

        require!(
            new_spent <= allowance.amount,
            VaultError::AllowanceExceeded
        );

        require!(
            **vault_info.lamports.borrow() >= amount,
            VaultError::VaultInsufficientBalance
        );

        **vault_info.lamports.borrow_mut() -= amount;
        **spender_info.lamports.borrow_mut() += amount;

        allowance.spent = new_spent;

        Ok(())
    }
}

// ----------------- Accounts -----------------

#[derive(Accounts)]
pub struct InitializeVault<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(
        init,
        payer = owner,
        space = 8 + Vault::LEN,
        seeds = [b"vault", owner.key().as_ref()],
        bump,
    )]
    pub vault: Account<'info, Vault>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Deposit<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(
        mut,
        seeds = [b"vault", owner.key().as_ref()],
        bump = vault.bump,
        has_one = owner,
    )]
    pub vault: Account<'info, Vault>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct SetAllowance<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(
        mut,
        seeds = [b"vault", owner.key().as_ref()],
        bump = vault.bump,
        has_one = owner,
    )]
    pub vault: Account<'info, Vault>,

    /// Spender who will be allowed to withdraw.
    pub spender: SystemAccount<'info>,

    #[account(
        init_if_needed,
        payer = owner,
        space = 8 + Allowance::LEN,
        seeds = [b"allowance", vault.key().as_ref(), spender.key().as_ref()],
        bump,
    )]
    pub allowance: Account<'info, Allowance>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Withdraw<'info> {
    #[account(mut)]
    pub spender: Signer<'info>,

    #[account(
        mut,
        seeds = [b"vault", vault.owner.as_ref()],
        bump = vault.bump,
    )]
    pub vault: Account<'info, Vault>,

    #[account(
        mut,
        seeds = [b"allowance", vault.key().as_ref(), spender.key().as_ref()],
        bump = allowance.bump,
        has_one = vault,
        has_one = spender,
    )]
    pub allowance: Account<'info, Allowance>,
}

// ----------------- State -----------------

#[account]
pub struct Vault {
    pub owner: Pubkey,
    pub bump: u8,
}

impl Vault {
    pub const LEN: usize = 32 + 1;
}

#[account]
pub struct Allowance {
    pub vault: Pubkey,
    pub owner: Pubkey,
    pub spender: Pubkey,
    pub amount: u64,
    pub spent: u64,
    pub bump: u8,
}

impl Allowance {
    pub const LEN: usize = 32 + 32 + 32 + 8 + 8 + 1;
}

// ----------------- Errors -----------------

#[error_code]
pub enum VaultError {
    #[msg("Amount must be greater than zero")]
    InvalidAmount,
    #[msg("Insufficient lamports in user account")]
    InsufficientUserBalance,
    #[msg("Insufficient lamports in vault")]
    VaultInsufficientBalance,
    #[msg("Attempted to reduce allowance below already-spent amount")]
    AllowanceLessThanAlreadySpent,
    #[msg("Withdrawal would exceed the allowance limit")]
    AllowanceExceeded,
    #[msg("Arithmetic overflow")]
    Overflow,
}
