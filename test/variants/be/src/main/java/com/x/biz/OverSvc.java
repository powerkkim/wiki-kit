package com.x.biz;
import org.springframework.stereotype.Service;
@Service
public class OverSvc {
    private final BizMapper bizMapper;
    // 이름이 같고 하는 일이 다르다: 어느 것이 불리는지 가리지 못한다. 둘 다 하는 조회는 확실, 한쪽만 하는 변경은 추정
    public Object calc(int a) {
        return bizMapper.selectList();
    }
    public Object calc(String a) {
        bizMapper.selectList();
        return bizMapper.updateOne();
    }
    // 이름이 같지만 한쪽이 다른 쪽을 부를 뿐이다: 가릴 필요가 없다
    public Object same(String a) {
        return same(1);
    }
    public Object same(int a) {
        return bizMapper.selectList();
    }
}
