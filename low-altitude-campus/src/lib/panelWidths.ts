export function limitPanels(v:{left:number;right:number},width:number,side?:'left'|'right'){
 const budget=Math.max(0,width-480-96);let left=Math.max(200,Math.min(420,v.left)),right=Math.max(220,Math.min(460,v.right));
 if(left+right>budget){if(side==='left')left=Math.max(200,budget-right);else right=Math.max(220,budget-left);}
 if(left+right>budget){left=Math.max(0,budget*200/420);right=Math.max(0,budget-left);}
 return {left,right};
}

