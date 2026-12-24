const loginTab=document.getElementById('loginTab');
const registerTab=document.getElementById('registerTab');
const loginForm=document.getElementById('loginForm');
const registerForm=document.getElementById('registerForm');
const heading=document.getElementById('heading');
const subheading=document.getElementById('subheading');
const toastBox=document.getElementById('toast');

function showToast(message){
  toastBox.textContent=message;
  toastBox.classList.add('show');
  clearTimeout(window.cmToastTimer);
  window.cmToastTimer=setTimeout(()=>toastBox.classList.remove('show'),2800);
}
function setMode(mode){
  const isRegister=mode==='register';
  loginForm.hidden=isRegister;
  registerForm.hidden=!isRegister;
  loginTab.classList.toggle('active',!isRegister);
  registerTab.classList.toggle('active',isRegister);
  loginTab.setAttribute('aria-selected',String(!isRegister));
  registerTab.setAttribute('aria-selected',String(isRegister));
  heading.textContent=isRegister?'নতুন দোকান নিবন্ধন করুন':'আপনার অ্যাকাউন্টে প্রবেশ করুন';
  subheading.textContent=isRegister?'আপনার দোকানের জন্য CASH MANAGER অ্যাকাউন্ট তৈরি করুন।':'Shop ID অথবা মোবাইল নম্বর দিয়ে লগইন করুন।';
}
loginTab.addEventListener('click',()=>setMode('login'));
registerTab.addEventListener('click',()=>setMode('register'));

loginForm.addEventListener('submit',event=>{
  event.preventDefault();
  showToast('লগইন চালু করতে নিরাপদ সার্ভার সংযোগ পরবর্তী ধাপে যুক্ত হবে।');
});
registerForm.addEventListener('submit',event=>{
  event.preventDefault();
  const pass=document.getElementById('registerPassword').value;
  const confirm=document.getElementById('confirmPassword').value;
  if(pass!==confirm){showToast('দুটি পাসওয়ার্ড এক নয়। আবার পরীক্ষা করুন।');return;}
  showToast('ফর্মটি প্রস্তুত। Shop ID তৈরির জন্য সার্ভার সংযোগ পরবর্তী ধাপে যুক্ত হবে।');
});
document.getElementById('forgotBtn').addEventListener('click',()=>{
  showToast('পাসওয়ার্ড পুনরুদ্ধার ব্যবস্থা সার্ভার সংযোগের পর চালু হবে।');
});
document.getElementById('language').addEventListener('change',event=>{
  showToast(event.target.value==='bn'?'বাংলা ভাষা নির্বাচিত':'English selected');
});
