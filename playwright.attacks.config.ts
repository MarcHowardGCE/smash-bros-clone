import {defineConfig} from '@playwright/test';
import network from './playwright.network.config';
export default defineConfig({...network,testMatch:'online-attacks.spec.ts'});
