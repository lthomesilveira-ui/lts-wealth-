'use strict';
// Historical manifests record the V225 foundation at the then-public root.
// Validate those exact bytes at their immutable release location. The current
// root is independently checked against the active release manifest.
module.exports=function historicalProtectedPath(file,expected){
 return file==='index.html'&&expected==='cca36731258680cc15a73fbad61c90ddf803358b741fd3ef58fefe5419eb688b'
  ?'releases/v225/index.html':file;
};
