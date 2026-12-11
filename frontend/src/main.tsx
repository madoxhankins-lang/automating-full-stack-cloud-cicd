import React from 'react';
import {createRoot} from 'react-dom/client';
import App from './App';
import './style.css';
window.addEventListener('error',event=>{fetch('/api/telemetry',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({message:event.message})}).catch(()=>{});});
createRoot(document.getElementById('root')!).render(<React.StrictMode><App/></React.StrictMode>);
