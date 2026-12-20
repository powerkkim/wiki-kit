package com.x.biz.common;
import org.springframework.web.bind.annotation.*;
// 모듈의 공통 API: 어느 메뉴에서나 부른다
@RestController
@RequestMapping("/api/biz/common")
public class CommonController {
    private final CommonService commonService;
    @PostMapping("/codes") public Object codes() { return commonService.codes(); }
    @PostMapping("/names") public Object names() { return commonService.names(); }
    @PostMapping("/log") public Object log() { return commonService.log(); }
}
