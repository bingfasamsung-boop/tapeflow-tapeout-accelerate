// Generated synthetic identities only; never import or use real wallet keys here.
import fs from 'node:fs/promises';
import path from 'node:path';
import {constants} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),E=require('../../../contracts/node_modules/ethers');
export const DEMO_LABELS=['买家演示钱包','卖家演示钱包','TapeFlow 默认仲裁演示钱包','其他仲裁演示钱包','新用户演示钱包（测试开通）'];
export async function loadDemoWallets(directory){
  const file=path.join(directory,'demo-wallets.json');let wallets;
  try{const keys=JSON.parse(await fs.readFile(file,'utf8'));if(!Array.isArray(keys)||keys.length<3)throw new Error('演示钱包文件无效，拒绝替换现有身份');wallets=keys.map(key=>new E.Wallet(key))}
  catch(error){if(error.code!=='ENOENT')throw error;wallets=Array.from({length:5},()=>E.Wallet.createRandom());await fs.writeFile(file,JSON.stringify(wallets.map(w=>w.privateKey)),{flag:'wx',mode:0o600});return wallets}
  if(wallets.length===3){
    // Preserve the original buyer, seller and immutable default-arbiter identities.
    try{await fs.copyFile(file,file+'.before-second-arbiter',constants.COPYFILE_EXCL)}catch(error){if(error.code!=='EEXIST')throw error}
    wallets.push(E.Wallet.createRandom());const pending=file+'.pending';
    await fs.writeFile(pending,JSON.stringify(wallets.map(w=>w.privateKey)),{flag:'wx',mode:0o600});await fs.rename(pending,file);
  }
  if(wallets.length===4){
    try{await fs.copyFile(file,file+'.before-tapesend-setup',constants.COPYFILE_EXCL)}catch(error){if(error.code!=='EEXIST')throw error}
    wallets.push(E.Wallet.createRandom());const pending=file+'.pending';
    await fs.writeFile(pending,JSON.stringify(wallets.map(w=>w.privateKey)),{flag:'wx',mode:0o600});await fs.rename(pending,file);
  }
  return wallets;
}
