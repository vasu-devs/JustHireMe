import pdfMake from "pdfmake/build/pdfmake";
import fonts from "pdfmake/build/vfs_fonts";

pdfMake.addVirtualFileSystem(fonts);

export function exportPdf(lines) {
  const doc=pdfMake.createPdf({
    pageSize:"A4", pageMargins:[48,48,48,48],
    defaultStyle:{fontSize:11,lineHeight:1.22,color:"#212b25"},
    styles:{
      entry:{fontSize:11,bold:true,margin:[0,4,0,1]},
      name:{fontSize:23,bold:true,margin:[0,0,0,3]},
      heading:{fontSize:13,bold:true,color:"#244d36",margin:[0,2,0,4]},
    },
    content:lines.map(({text,type})=>({text:text || " ",style:type,fontSize:!text ? 7 : undefined,
      headlineLevel:type==="body" ? undefined : 1})),
    pageBreakBefore:(node,following)=>node.headlineLevel===1 && !following.length,
  });
  return new Promise(resolve=>doc.getBlob(resolve));
}
