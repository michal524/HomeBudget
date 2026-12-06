import React, { useEffect, useRef } from 'react';

// Axonometric drawing of a columned pavilion on the sign-in cover.
export function Pavilion() {
  const ref = useRef(null);
  useEffect(()=>{
    const canvas=ref.current;
    const ctx=canvas.getContext('2d');
    ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.save();
    ctx.scale(2,2);
    const project=([x,y,z])=>[245+(x-y)*0.83,203+(x+y)*0.34-z];
    function face(points,fill,line='#a4cbb2') {
      ctx.beginPath();
      points.map(project).forEach(([x,y],i)=>i ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
      ctx.closePath();
      ctx.fillStyle=fill; ctx.fill();
      ctx.strokeStyle=line; ctx.lineWidth=.85; ctx.stroke();
    }
    function slab(x,y,z,w,d,h) {
      face([[x,y+d,z],[x+w,y+d,z],[x+w,y+d,z+h],[x,y+d,z+h]],'#285344');
      face([[x+w,y,z],[x+w,y+d,z],[x+w,y+d,z+h],[x+w,y,z+h]],'#173e35');
      face([[x,y,z+h],[x+w,y,z+h],[x+w,y+d,z+h],[x,y+d,z+h]],'#386851');
    }
    slab(-155,-95,0,310,190,8);
    slab(-150,-90,8,300,180,7);
    slab(-145,-85,15,290,170,7);
    const columns=[];
    for (const y of [-61,61]) for (const x of [-116,-70,-24,24,70,116]) columns.push([x,y]);
    columns.sort(([x,y],[u,v])=>(x+y)-(u+v));
    for (const [x,y] of columns) {
      slab(x-9,y-9,22,18,18,5);
      slab(x-6,y-6,27,12,12,77);
      slab(x-10,y-10,104,20,20,7);
    }
    slab(-142,-83,111,284,166,10);
    slab(-146,-87,121,292,174,6);
    face([[-146,-87,127],[0,-87,166],[0,87,166],[-146,87,127]],'#577e62');
    face([[-146,87,127],[146,87,127],[0,87,166]],'#315d49');
    face([[0,-87,166],[146,-87,127],[146,87,127],[0,87,166]],'#47775c');
    for(let y=-78;y<87;y+=9) {
      const [x1,y1]=project([0,y,166]),[x2,y2]=project([146,y,127]);
      ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.strokeStyle='#82a98d';ctx.lineWidth=.55;ctx.stroke();
    }
    ctx.restore();
  },[]);
  return <canvas className="pavilion" ref={ref} width="980" height="680" aria-hidden="true"/>;
}
