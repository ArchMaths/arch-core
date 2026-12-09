// Pointer operation modes. 2D and 3D keep separate modes; the status-pill button (or its copy in the
// top-right pill when the status pill is hidden) cycles through the modes of the current dimension.
const ArchOperationModes=(()=>{
    'use strict';
    // Glyphs share one style: black, 1.5 stroke, round joins, on a 24 unit canvas.
    const ink='fill="none" stroke="#000" stroke-linecap="round" stroke-linejoin="round"';
    const place=(x,y,s,body)=>'<g transform="translate('+x+' '+y+') scale('+s+')">'+body+'</g>';
    // Windows-style hand cursor: index finger raised, three folded fingers, thumb to the left.
    const hand=s=>'<g '+ink+' stroke-width="'+(1.75/s)+'"><path d="M4.2 9.2V2.3a1.05 1.05 0 0 1 2.1 0V7a1.05 1.05 0 0 1 2.1 0v.5a1.05 1.05 0 0 1 2.1 0v.6a1.05 1.05 0 0 1 2.1 0v3.4c0 2.3-1.5 3.9-3.8 3.9H7.9c-1.2 0-2-.4-2.8-1.3L1.9 10.6a1.05 1.05 0 0 1 1.6-1.3z"/>'+
        '<path d="M6.3 7v2.3M8.4 7.5v1.8M10.5 8.1v1.2"/></g>';
    // Solid arrow pointer with slightly rounded corners.
    const arrow=s=>'<path d="M1 1V13.6L4.2 10.6 6.4 15.2 8.6 14.2 6.5 9.7H11Z" fill="#000" stroke="#000" stroke-width="'+(1.3/s)+'" stroke-linejoin="round"/>';
    // The sidebar "几何" icon and the "开启批注编辑" pen, redrawn at the origin.
    const geometry=s=>'<g '+ink+' stroke-width="'+(1.75/s)+'"><path d="M.75 12.3V5.17M7.78 11.7 1.05 5.17M.85 12.3h7.33"/><circle cx="8.84" cy="3.61" r="2.86"/></g>';
    const pen=s=>'<path transform="translate(-233.88 -173.63)" fill="#000" stroke="#000" stroke-width="'+(.8/s)+'" d="M242.16614,175.08219c0.23111,-0.02813 0.46712,-0.01605 0.67909,0.04993c0.21198,0.06598 0.41756,0.16333 0.58785,0.30577c0.17029,0.14243 0.32171,0.29737 0.43782,0.49738c0.11612,0.20001 0.18321,0.41618 0.21133,0.64729c0.02812,0.23111 0.01483,0.45707 -0.05116,0.66905c-0.06599,0.21197 -0.16333,0.41756 -0.31459,0.59912l-4.55163,5.83603c-0.13239,0.16907 -0.29098,0.29033 -0.49588,0.36626l-2.2515,0.85522c-0.0201,0.00244 -0.02892,0.01372 -0.03897,0.01494c-0.01005,0.00122 -0.03015,0.00367 -0.05024,0.00611c-0.10048,0.01223 -0.19582,-0.01697 -0.27471,-0.07874c-0.0789,-0.06178 -0.13009,-0.14733 -0.14232,-0.24781c-0.00245,-0.02009 -0.00489,-0.04019 -0.00611,-0.05024c-0.00122,-0.01005 -0.00367,-0.03015 0.00516,-0.04141l0.31163,-2.38329c0.00909,-0.09288 0.03706,-0.19826 0.07629,-0.2948c0.03924,-0.09655 0.08975,-0.18427 0.15153,-0.26317l4.55163,-5.83603c0.14121,-0.18034 0.30741,-0.32293 0.50742,-0.43905c0.20001,-0.11612 0.43629,-0.18565 0.65736,-0.21256zM242.25782,175.8358c-0.12058,0.01467 -0.24877,0.05067 -0.35318,0.11436c-0.10442,0.06369 -0.20639,0.14748 -0.28583,0.24892l-4.55041,5.84608c-0.04412,0.05636 -0.06694,0.12031 -0.07969,0.18305l-0.22544,1.75077l1.66693,-0.63112c0.06789,-0.02865 0.11447,-0.06492 0.16864,-0.1225l4.55284,-5.82598c0.07943,-0.10144 0.13754,-0.21048 0.17311,-0.33717c0.03557,-0.12669 0.04099,-0.24973 0.02632,-0.3703c-0.0159,-0.13063 -0.05066,-0.24876 -0.11558,-0.36324c-0.06492,-0.11447 -0.14748,-0.20639 -0.23765,-0.277c-0.09017,-0.07061 -0.20927,-0.12749 -0.32714,-0.17433c-0.11787,-0.04684 -0.28231,-0.05742 -0.41294,-0.04153z"/>';
    // Cube with rounded edges.
    const cube=s=>'<g '+ink+' stroke-width="'+(1.75/s)+'"><path d="M6.5.9 12 3.9V10.1L6.5 13.1 1 10.1V3.9Z"/><path d="M1 3.9 6.5 6.9 12 3.9M6.5 6.9V13.1"/></g>';
    const only='<text x="23.6" y="23.2" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="6.6" font-weight="700" fill="#000">only</text>';
    const svg=body=>'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><rect width="24" height="24" fill="#fff" fill-opacity=".008"/>'+body+'</svg>');
    const modes={
        '2d':[
            {key:'all',label:'移动+选择',detail:'可点按函数、移动几何对象、编辑批注',icon:svg(place(.6,.4,.95,hand(.95))+place(14,11,.62,arrow(.62)))},
            {key:'geometry',label:'移动+选择（函数与几何）',detail:'可点按函数、编辑几何对象，批注不可编辑',icon:svg(place(1.3,1.6,.9,geometry(.9))+place(14,11,.62,arrow(.62)))},
            {key:'annotation',label:'移动+选择（批注）',detail:'只能编辑批注，函数和几何对象不响应点按',icon:svg(place(1,1,1.02,pen(1.02))+place(14,11,.62,arrow(.62)))},
            {key:'pan',label:'仅移动',detail:'只能平移和缩放坐标系',icon:svg(place(4.6,0,.98,hand(.98))+only)}
        ],
        '3d':[
            {key:'all',label:'旋转+移动+选择',detail:'拖动空白处旋转，拖动 XY 平面平移，可点选和拖动几何对象',icon:svg(place(.8,.6,.82,cube(.82))+place(13,.2,.74,hand(.74))+place(9.4,13.4,.6,arrow(.6)))},
            {key:'pan',label:'旋转+移动',detail:'拖动空白处旋转，拖动 XY 平面平移，几何对象不可选',icon:svg(place(.8,.6,.95,cube(.95))+place(12.6,9,.8,hand(.8)))},
            {key:'select',label:'旋转+选择',detail:'拖动旋转，可点选和拖动几何对象，不能平移',icon:svg(place(.8,.6,.95,cube(.95))+place(14,11,.62,arrow(.62)))},
            {key:'rotate',label:'仅旋转',detail:'只能旋转和缩放视角',icon:svg(place(3.4,.3,1.25,cube(1.25))+only)}
        ]
    };
    const defaults={'2d':'all','3d':'all'}, off={'2d':'pan','3d':'rotate'};
    const list=dim=>modes[dim==='3d'?'3d':'2d'];
    function normalize(dim,key) {return list(dim).some(m=>m.key===key)?key:defaults[dim==='3d'?'3d':'2d'];}
    function find(dim,key) {return list(dim).find(m=>m.key===normalize(dim,key));}
    function next(dim,key) {const all=list(dim),i=all.findIndex(m=>m.key===normalize(dim,key));return all[(i+1)%all.length].key;}
    // Top notification shown when the mode changes, e.g. "移动几何对象：开，移动批注对象：开".
    const flag=v=>v?'开':'关';
    function summary(dim,key) {
        key=normalize(dim,key);
        if(dim==='3d')return '平移视图：'+flag(key==='all'||key==='pan')+'，移动几何对象：'+flag(key==='all'||key==='select');
        return '移动几何对象：'+flag(key==='all'||key==='geometry')+'，移动批注对象：'+flag(key==='all'||key==='annotation');
    }
    // Archives before 2.1.03 stored one switch for both views: on = default mode, off = the most restricted mode.
    function fromLegacy(dim,enabled) {return enabled===false?off[dim]:defaults[dim];}
    return {modes,defaults,off,list,normalize,find,next,summary,fromLegacy};
})();
