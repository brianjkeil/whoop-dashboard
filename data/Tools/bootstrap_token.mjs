// One-time: exchanges a WHOOP authorization code for tokens and stores the refresh token encrypted in data/token.enc.
import path from 'path'; import {fileURLToPath} from 'url'; import {saveToken,tokenRequest} from './whoop_lib.mjs';
const DATA=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const code=(process.env.AUTH_CODE||'').trim(), redirect=process.env.REDIRECT_URI||'http://localhost:3000/callback';
if(!code) throw new Error('AUTH_CODE is empty');
const t=await tokenRequest({grant_type:'authorization_code',code,redirect_uri:redirect});
if(!t.refresh_token) throw new Error('No refresh_token returned; make sure the "offline" scope was requested');
saveToken(path.join(DATA,'token.enc'),t.refresh_token); console.log('token saved (encrypted)');
