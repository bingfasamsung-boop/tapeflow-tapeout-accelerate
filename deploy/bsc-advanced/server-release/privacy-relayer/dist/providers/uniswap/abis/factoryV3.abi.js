export const FactoryV3ABI = [
    {
        type: 'function',
        name: 'getPool',
        stateMutability: 'view',
        inputs: [
            { name: 'tokenA', type: 'address' },
            { name: 'tokenB', type: 'address' },
            { name: 'fee', type: 'uint24' }
        ],
        outputs: [
            { name: 'pool', type: 'address' }
        ]
    }
];
//# sourceMappingURL=factoryV3.abi.js.map