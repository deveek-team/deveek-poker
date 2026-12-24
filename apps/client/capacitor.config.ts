import type {CapacitorConfig} from '@capacitor/cli'
const config:CapacitorConfig={
  appId:'com.deveek.poker',
  appName:'Lulu Poker',
  webDir:'dist',
  server:{androidScheme:'https'},
  plugins:{SystemBars:{style:'DARK',insetsHandling:'native'}},
  ios:{contentInset:'never'},
  backgroundColor:'#09262f'
}
export default config
