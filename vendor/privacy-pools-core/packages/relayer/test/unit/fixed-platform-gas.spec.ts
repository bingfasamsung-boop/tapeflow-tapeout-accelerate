import {describe,it,expect,vi,beforeEach} from 'vitest';
const mocks=vi.hoisted(()=>({getAssetConfig:vi.fn(),getGasPrice:vi.fn(),quote:vi.fn()}));
vi.mock('../../src/config/index.js',()=>({getAssetConfig:mocks.getAssetConfig}));
vi.mock('../../src/providers/index.js',()=>({web3Provider:{getGasPrice:mocks.getGasPrice},quoteProvider:{quoteNativeTokenInERC20:mocks.quote}}));
import {QuoteService} from '../../src/services/quote.service.js';
describe('BSC fixed platform-gas fee',()=>{
  beforeEach(()=>{vi.clearAllMocks();mocks.getGasPrice.mockResolvedValue(3000000000n);mocks.getAssetConfig.mockReturnValue({fee_mode:'fixed-platform-gas',fee_bps:100n})});
  const request={chainId:56,assetAddress:'0x5ce033B2bFCa3Af30b3e8C8457DeaF776A8b695a' as `0x${string}`,amountIn:100000000n,baseFeeBPS:100n,extraGas:false};
  it('charges exactly 1% even without DEX liquidity',async()=>{mocks.quote.mockRejectedValue(Error('No liquidity'));const q=await new QuoteService().quoteFeeBPSNative(request);expect(q.feeBPS).toBe(100n);expect(q.path).toEqual([]);expect(mocks.quote).not.toHaveBeenCalled()});
  it('cannot silently charge for extra gas gifts',async()=>{await expect(new QuoteService().quoteFeeBPSNative({...request,extraGas:true})).rejects.toThrow('extra gas gift')});
  it('rejects a fee beyond the configured policy cap or zero withdrawal',async()=>{mocks.getAssetConfig.mockReturnValue({fee_mode:'fixed-platform-gas',fee_bps:501n});await expect(new QuoteService().quoteFeeBPSNative(request)).rejects.toThrow('Invalid');mocks.getAssetConfig.mockReturnValue({fee_mode:'fixed-platform-gas',fee_bps:100n});await expect(new QuoteService().quoteFeeBPSNative({...request,amountIn:0n})).rejects.toThrow('Invalid')});
});
