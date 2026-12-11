import { getBase64Encoder, getTransactionDecoder, type Transaction } from '@solana/kit'

/** Jupiter's free swap API: quote, then a ready-to-sign transaction for the wallet. */
const JUP = 'https://lite-api.jup.ag/swap/v1'
export const WSOL = 'So11111111111111111111111111111111111111112'

export interface JupQuote {
  inputMint: string
  outputMint: string
  inAmount: string
  outAmount: string
  otherAmountThreshold: string
  priceImpactPct: string
  slippageBps: number
  routePlan: { swapInfo: { label?: string } }[]
}

export async function jupQuote(params: {
  inputMint: string
  outputMint: string
  amount: bigint
  slippageBps?: number
}) {
  const q = new URLSearchParams({
    inputMint: params.inputMint,
    outputMint: params.outputMint,
    amount: params.amount.toString(),
    slippageBps: String(params.slippageBps ?? 300),
    restrictIntermediateTokens: 'true',
  })
  const res = await fetch(`${JUP}/quote?${q}`)
  const body = (await res.json()) as JupQuote & { error?: string }
  if (!res.ok || body.error) throw new Error(body.error ?? 'No route: nobody is making a market in this token.')
  return body
}

export async function jupSwapTransaction(quote: JupQuote, userPublicKey: string): Promise<Transaction> {
  const res = await fetch(`${JUP}/swap`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      quoteResponse: quote,
      userPublicKey,
      dynamicComputeUnitLimit: true,
      dynamicSlippage: true,
      prioritizationFeeLamports: { priorityLevelWithMaxLamports: { maxLamports: 1_000_000, priorityLevel: 'high' } },
    }),
  })
  const body = (await res.json()) as { swapTransaction?: string; error?: string }
  if (!res.ok || !body.swapTransaction) throw new Error(body.error ?? 'Jupiter could not build the swap.')
  return getTransactionDecoder().decode(getBase64Encoder().encode(body.swapTransaction)) as Transaction
}
