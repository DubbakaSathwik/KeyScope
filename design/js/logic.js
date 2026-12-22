// State, data and behaviour, verbatim from the final prototype. All results are simulated.
const TOOLS=[
{id:'text',name:'Text and research',on:true,action:'Send',hint:'Ask anything',sample:'Explain an API rate limit to a first-year student.',reply:'A rate limit is the most requests a service accepts in a set period. Go over it and you are asked to wait.'},
{id:'vision',name:'Image analysis',on:true,file:'image/*',action:'Analyze image',hint:'Ask about the image',sample:'What is in this picture?',reply:'Sample answer: a paper boat floating on calm water, drawn in thin black lines.'},
{id:'imagegen',name:'Image generation',on:false,why:'Not supported by this sample model.',action:'Generate',hint:'Describe the image',sample:'A paper boat on calm water, black and white.',kind:'image'},
{id:'videogen',name:'Video generation',on:false,why:'Needs a paid plan.',action:'Generate video',hint:'Describe the video',sample:'A paper boat drifting slowly.',kind:'player',reply:'Sample clip, 6 seconds.'},
{id:'videoan',name:'Video analysis',on:false,why:'Not supported by this sample model.',file:'video/*',action:'Analyze video',hint:'Ask about the video',sample:'What happens in this clip?',reply:'Sample answer: a small boat drifts from left to right.'},
{id:'audio',name:'Audio',on:false,why:'Not yet verified.',file:'audio/*',action:'Run audio',hint:'Type text to speak, or add a file',sample:'Welcome to Keyscope.',kind:'player',reply:'Sample audio, 3 seconds.'},
{id:'pdf',name:'PDF',on:true,file:'.pdf',action:'Read PDF',hint:'Ask about the PDF',sample:'Summarize this document.',reply:'Sample answer: the document lists three deadlines and the papers needed for each.'},
{id:'tools',name:'Tool use',on:true,action:'Run',hint:'Ask something that needs a tool',sample:'What is the weather in Hyderabad?',reply:'Sample tool call: get_weather(city: "Hyderabad")'}];
const ABOUT={"text": "Send a prompt and read the answer. You can then ask the judge to score it.", "vision": "Add a picture and ask about it. Good for checking how well a model reads images.", "imagegen": "Describe an image. Clear details about subject and style give better results.", "videogen": "Describe a short clip. This is often slow and can cost more than text.", "videoan": "Add a short clip and ask about what happens in it.", "audio": "Type text to hear it spoken, or add a recording to get it written down.", "pdf": "Add a document and ask for a summary, a date or a detail.", "tools": "Ask something that needs a tool. You see the call the model chooses, not a real action."};
const PICK={vision:['Drop an image here','PNG, JPG or WEBP'],videoan:['Drop a video here','MP4, MOV or WEBM'],audio:['Drop an audio file here','MP3, WAV or M4A'],pdf:['Drop a PDF here','PDF only']};
const ANSWERS=[['Which models are free?','Free tiers change often. Check the pricing page of your provider before you choose.'],['Where do I find the name?','Your provider lists model names in its documentation. Copy the name exactly.'],['What is a scan?','Small checks that show which kinds of input and output a model accepts.']];
class Component extends KS.DCLogic {
  constructor(p){super(p);this.state={screen:'landing',how:false,agreed:false,apiKey:'',model:'',show:false,answer:'',step:0,all:false,tool:'text',prompt:'',file:'',size:'',over:false,status:'empty',scored:false,playing:false,pos:0,toast:'',more:false};}
  componentWillUnmount(){this.stop();}
  stop(){clearInterval(this.scanT);clearTimeout(this.sendT);clearInterval(this.playT);}
  go(screen){this.stop();this.setState({screen,more:false,playing:false,status:this.state.status==='busy'?'empty':this.state.status});if(typeof window!=='undefined'&&window.scrollTo)window.scrollTo(0,0);}
  flash(toast){clearTimeout(this.toastT);this.setState({toast});this.toastT=setTimeout(()=>this.setState({toast:''}),1800);}
  scan(){if(!this.state.apiKey.trim()||!this.state.model.trim()){this.flash('Add a sample key and a model name');return;}
    this.go('scan');this.setState({step:0});
    this.scanT=setInterval(()=>{const n=this.state.step+1;if(n>=20){this.go('results');}else this.setState({step:n});},130);}
  take(f){if(!f)return;const t=TOOLS.find(x=>x.id===this.state.tool),ext={vision:/\.(png|jpe?g|webp)$/i,videoan:/\.(mp4|mov|webm)$/i,audio:/\.(mp3|wav|m4a)$/i,pdf:/\.pdf$/i}[t.id];
    if(ext&&!ext.test(f.name)){this.flash('That file type does not fit this page');return;}
    this.setState({file:f.name,size:f.size>1048576?(f.size/1048576).toFixed(1)+' MB':Math.max(1,Math.round(f.size/1024))+' KB',status:'empty',scored:false});}
  openTool(id){this.stop();this.setState({screen:'work',tool:id,more:false,prompt:'',file:'',status:'empty',scored:false,playing:false,pos:0});}
  send(){const s=this.state,t=TOOLS.find(x=>x.id===s.tool);
    if(!s.prompt.trim()&&!s.file){this.flash('Type something or add a file');return;}
    this.stop();this.setState({status:'busy',scored:false,playing:false,pos:0});
    this.sendT=setTimeout(()=>this.setState({status:'done'}),1100);}
  play(){if(this.state.playing){clearInterval(this.playT);this.setState({playing:false});return;}
    this.setState({playing:true,pos:this.state.pos>=100?0:this.state.pos});
    this.playT=setInterval(()=>{const p=this.state.pos+4;if(p>=100){clearInterval(this.playT);this.setState({pos:100,playing:false});}else this.setState({pos:p});},200);}
  renderVals(){const s=this.state,t=TOOLS.find(x=>x.id===s.tool);
    const caps=TOOLS.map(x=>{const open=x.on||s.all;return {name:x.name,status:x.on?'Supported':(s.all?'Unlocked for demo':x.why.replace(' by this sample model.','').replace('.','')),cls:s.screen==='work'&&s.tool===x.id?'on':(open?'':'q'),lockText:open?'':'locked',open:()=>this.openTool(x.id)};});
    const unlocked=t.on||s.all,done=s.status==='done',kind=t.kind||'text';
    const tab=(label,id)=>({label,cls:!s.more&&s.tool===id?'on':'',open:()=>this.openTool(id)});
    return {
      isLanding:s.screen==='landing',isLogin:s.screen==='login',isTerms:s.screen==='terms',isSetup:s.screen==='setup',isScan:s.screen==='scan',isResults:s.screen==='results',isWork:s.screen==='work',
      toast:s.toast,how:s.how,agreed:s.agreed,notAgreed:!s.agreed,apiKey:s.apiKey,model:s.model,modelName:s.model||'sample-model',keyType:s.show?'text':'password',keyLabel:s.show?'Hide':'Show',answer:s.answer,
      questions:ANSWERS.map(a=>({label:a[0],ask:()=>this.setState({answer:a[1]})})),
      pct:(s.step+1)*5+'%',scanStep:['Checking the key','Reading model details','Sending a small text probe','Preparing your pages'][Math.min(3,Math.floor(s.step/5))],
      caps,allLabel:s.all?'Show scan result only':'Unlock all for demo',tool:{about:ABOUT[t.id],pickTitle:(PICK[t.id]||['',''])[0],formats:(PICK[t.id]||['',''])[1],name:t.name,action:t.action,hint:t.hint,accept:t.file||'',reply:t.reply||''},
      locked:!unlocked,unlocked,lockReason:t.why||'',needsFile:!!t.file,noFile:!s.file,file:s.file,fileSize:s.size,overCls:s.over?'over':'',prompt:s.prompt,
      busy:s.status==='busy',empty:s.status==='empty',done,showText:done&&kind==='text',showImage:done&&kind==='image',showPlayer:done&&kind==='player',
      timeText:done?'Demo response':'',canJudge:done&&s.tool==='text'&&!s.scored,scored:s.scored,
      scores:[['Accuracy',8],['Clarity',9],['Follows instructions',8]].map(a=>({name:a[0],value:a[1]+'/10',w:a[1]*10+'%'})),
      playLabel:s.playing?'Pause':'Play',played:s.pos+'%',more:s.more,
      tabs:[tab('Text','text'),tab('Image','vision'),tab('PDF','pdf'),{label:'More',cls:s.more?'on':'',open:()=>this.setState({more:!s.more})}],
      goHome:()=>this.go('landing'),goLogin:()=>this.go('login'),goSetup:()=>this.go('setup'),signIn:()=>this.go(s.agreed?'setup':'terms'),
      signOut:()=>{this.stop();this.setState({screen:'landing',agreed:false,apiKey:'',model:'',all:false,prompt:'',file:'',status:'empty',more:false});},
      toggleHow:()=>this.setState({how:!s.how}),toggleAgree:()=>this.setState({agreed:!s.agreed}),toggleKey:()=>this.setState({show:!s.show}),
      setKey:e=>this.setState({apiKey:e.target.value}),setModel:e=>this.setState({model:e.target.value}),setPrompt:e=>this.setState({prompt:e.target.value}),
      setFile:e=>this.take(e.target.files&&e.target.files[0]),removeFile:()=>this.setState({file:'',size:'',status:'empty'}),
      dragOver:e=>{e.preventDefault();if(!this.state.over)this.setState({over:true});},dragLeave:()=>this.setState({over:false}),
      drop:e=>{e.preventDefault();this.setState({over:false});this.take(e.dataTransfer&&e.dataTransfer.files[0]);},
      startScan:()=>this.scan(),openPages:()=>this.openTool('text'),toggleAll:()=>this.setState({all:!s.all}),
      useSample:()=>this.setState({prompt:t.sample}),send:()=>this.send(),judge:()=>{this.setState({scored:true});},togglePlay:()=>this.play(),
      clear:()=>{this.stop();this.setState({status:'empty',prompt:'',file:'',scored:false,playing:false,pos:0});},
      copy:()=>{try{navigator.clipboard.writeText(t.reply||s.prompt).then(()=>this.flash('Copied'),()=>this.flash('Copy is not available here'));}catch(e){this.flash('Copy is not available here');}}
    };}
}
window.KS.Component = Component;
