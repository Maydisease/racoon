import {NgModule} from '@angular/core';

import {TransformEditorShellComponent} from './transform-editor-shell.component';
import {TransformComponent} from "./transform.component";
import {RouterModule, Routes} from "@angular/router";
import {CdkDrag} from "@angular/cdk/drag-drop";
import {DatePipe, NgIf, NgOptimizedImage} from "@angular/common";
import {ShareModule} from "../../share/share.module";
import {Png2IconComponent} from "./png2Icon/png2Icon.component";
import {Text2Base64Component} from "./text2Base64/text2Base64.component";
import {Text2Md5Component} from "./text2Md5/text2Md5.component";
import {UrlEncodeComponent} from "./urlEncode/urlEncode.component";
import {FormatJsonComponent} from "./formatJson/formatJson.component";
import {Image2Base64Component} from "./image2Base64/image2Base64.component";
import {TextDiffComponent} from "./textDiff/textDiff.component";
import {Text2AesComponent} from "./text2Aes/text2Aes.component";
import {Text2SM2Component} from "./text2SM2/text2SM2.component";
import {Text2SM3Component} from "./text2SM3/text2SM3.component";
import {Text2SM4Component} from "./text2SM4/text2SM4.component";
import {TotpComponent} from "./totp/totp.component";

export const routers: Routes = [
  {
    path: '',
    component: TransformComponent,
    children: [
      {
        path: '',
        pathMatch: 'full',
        redirectTo: 'png2Icon',
      },
      {
        path: "png2Icon",
        component: Png2IconComponent,
        data: {
          title: "PNG To Icon"
        }
      },
      {
        path: "text2Base64",
        component: Text2Base64Component,
        data: {
          title: "Text To Base64"
        }
      },
      {
        path: "image2Base64",
        component: Image2Base64Component,
        data: {
          title: "Image To Base64"
        }
      },
      {
        path: "text2Md5",
        component: Text2Md5Component,
        data: {
          title: "Text To Md5"
        }
      },
      {
        path: "urlEncode",
        component: UrlEncodeComponent,
        data: {
          title: "URL Encode"
        }
      },
      {
        path: "formatJson",
        component: FormatJsonComponent,
        data: {
          title: "Format Json"
        }
      },
      {
        path: "textDiff",
        component: TextDiffComponent,
        data: {
          title: "Text Diff"
        }
      },
      {
        path: "aes",
        component: Text2AesComponent,
        data: {
          title: "Text To AES"
        }
      },
      {
        path: "sm2",
        component: Text2SM2Component,
        data: {
          title: "Text To SM2(RSA)"
        }
      },
      {
        path: "sm3",
        component: Text2SM3Component,
        data: {
          title: "Text To SM3(Hash)"
        }
      },
      {
        path: "sm4",
        component: Text2SM4Component,
        data: {
          title: "Text To SM4(AES)"
        }
      },
      {
        path: "totp",
        component: TotpComponent,
        data: {
          title: "2FA (TOTP)"
        }
      },
    ]
  }
];

@NgModule({
  imports: [
    RouterModule.forChild(routers),
    TransformEditorShellComponent,
    CdkDrag,
    NgOptimizedImage,
    ShareModule,
    DatePipe,
    NgIf
  ],
  exports: [],
  declarations: [
    TransformComponent,
    Png2IconComponent,
    Text2Base64Component,
    Text2Md5Component,
    UrlEncodeComponent,
    FormatJsonComponent,
    TextDiffComponent,
    Text2AesComponent,
    Text2SM2Component,
    Text2SM3Component,
    Text2SM4Component,
    TotpComponent,
    Image2Base64Component
  ],
  providers: [],
})
export class TransformModule {
}
