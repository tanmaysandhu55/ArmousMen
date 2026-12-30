import {finishSamurai} from '../../src/game/samuraiFinish.js';
export {surfaces,response} from '../../src/game/samuraiFinish.js';

export function dress(player,id){
  finishSamurai(player.vanguard.model,player.materials,id);
}
