import {defineConfig} from '@playwright/test'

const port=26580
export default defineConfig({
  testDir:'tests',testMatch:'**/*.spec.ts',workers:1,retries:0,timeout:45000,
  use:{
    baseURL:'http://127.0.0.1:'+port,
    browserName:process.env.PW_WEBKIT?'webkit':'chromium',
    channel:process.env.PW_WEBKIT?undefined:process.env.PW_BUNDLED?'chromium':'chrome',
    headless:true,
    launchOptions:process.env.PW_WEBKIT?{}:{args:['--enable-unsafe-swiftshader','--mute-audio']},
    trace:'retain-on-failure',
    screenshot:'only-on-failure',
  },
  webServer:{
    command:'node apps/server/dist/main.mjs',
    url:'http://127.0.0.1:'+port+'/health',
    env:{PORT:String(port),HOST:'127.0.0.1',POKER_DB:':memory:',DATABASE_URL:''},
    reuseExistingServer:false
  }
})
