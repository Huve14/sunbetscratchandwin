export const MINIMUM_DEPOSIT = 50;

export const DEPOSIT_TIERS = [
  { tier: 'bronze', range: 'R50–R150.99', outcome: 'Bronze' },
  { tier: 'silver', range: 'R151–R999.99', outcome: 'Silver' },
  { tier: 'gold', range: 'R1,000+', outcome: 'Money Machine entry' },
] as const;
