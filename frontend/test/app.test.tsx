// @vitest-environment jsdom
import React from 'react';
import {it,expect,vi,afterEach} from 'vitest';
import {render,screen,cleanup} from '@testing-library/react';
import App from '../src/App';
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
it('renders data only after successful API and database checks',async()=>{vi.stubGlobal('fetch',vi.fn(async(path:string)=>({ok:true,json:async()=>path.endsWith('message')?{text:'Hello from the backend!',version:'abc123'}:path.endsWith('data')?[{id:1,name:'Test record',description:'From PostgreSQL',created_at:'2026-12-11'}]:{database:'connected'}})));render(<App/>);expect(await screen.findByText('Test record')).toBeTruthy();expect(await screen.findByText('All application checks passed')).toBeTruthy();});
it('shows a failed connection without claiming success',async()=>{vi.stubGlobal('fetch',vi.fn(async()=>({ok:false,status:503})));render(<App/>);expect(await screen.findByText('Connection needs attention')).toBeTruthy();expect(screen.queryByText('All application checks passed')).toBeNull();});
