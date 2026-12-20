package com.x.doc;
@RestController
@RequestMapping("/api/doc")
public class DocController {
  private final DocService docService;
  @GetMapping
  public List<Map> list(@RequestParam Map p) { return docService.list(p); }
  @GetMapping("/{docNo}")
  public Map get(@PathVariable String docNo) { return docService.get(docNo); }
  @PostMapping
  public void create(@RequestBody Map b) { docService.create(b); }
}
